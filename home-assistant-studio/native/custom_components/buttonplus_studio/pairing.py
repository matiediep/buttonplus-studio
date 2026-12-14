"""Button+ Studio short-code provisioning for the encrypted Button+ HTTP connection."""
import hashlib
import hmac
from ipaddress import IPv4Address
import json
import re
import secrets
import struct

from Crypto.PublicKey import ECC
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

ORDER = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551


def _point(public):
    return ECC.import_key(bytes.fromhex(public), curve_name="P-256").pointQ


def _bytes(point):
    if point.is_point_at_infinity():
        raise ValueError("Ongeldig beveiligd koppelbericht.")
    return b"\x04" + int(point.x).to_bytes(32,"big") + int(point.y).to_bytes(32,"big")


def short_code(value):
    code = re.sub(r"[\s-]", "", value.upper())
    if re.fullmatch(r"[0-9A-HJKMNP-TV-Z]{5}", code) is None:
        raise ValueError("Gebruik de vijftekencode op het scherm van het paneel.")
    return code


def encrypt_offer(panel, code, configuration):
    identity = f"buttonplus-pair/v2/{panel['id']}/{panel['challenge']}".encode()
    password = int.from_bytes(hashlib.sha256(identity+b"/"+short_code(code).encode()).digest(),"big") % ORDER or 1
    m = _point("02886e2f97ace46e55ba9dd7242579f2993b64e16ef3dcab95afd497333d8fa12f")
    n = _point("03d8bbd6c639c62937b04d997f38c3770719c629d7014d49a24b4f98baa1292b49")
    ephemeral = ECC.generate(curve="P-256")
    client = _bytes(ephemeral.pointQ + m * password)
    peer = bytes.fromhex(panel["spake2"])
    shared = _bytes((_point(panel["spake2"]) + -(n * password)) * int(ephemeral.d))
    transcript = hashlib.sha256()
    for field in (b"studio", identity, client, peer, shared, password.to_bytes(32,"big")):
        transcript.update(struct.pack("<Q",len(field)))
        transcript.update(field)
    keys = transcript.digest()
    confirmation = HKDF(algorithm=hashes.SHA256(),length=32,salt=None,info=b"ConfirmationKeys").derive(keys[16:])
    iv = secrets.token_bytes(12)
    plain = json.dumps(configuration,separators=(",",":")).encode()
    return (
        client + hmac.digest(confirmation[:16],peer,"sha256") + iv + AESGCM(keys[:16]).encrypt(iv,plain,identity),
        hmac.digest(confirmation[16:],client,"sha256").hex(),
    )


def local_ipv4(value):
    ip = IPv4Address(value)
    if not (ip.is_private and not ip.is_loopback and not ip.is_multicast and not ip.is_unspecified
            and not ip.is_reserved):
        raise ValueError("Gebruik een bereikbaar lokaal IPv4-adres.")
    return str(ip)


def checked_panel(info, minimum):
    if (
        not isinstance(info,dict)
        or info.get("state") != "ready"
        or not re.fullmatch(r"[a-f0-9]{6}",info.get("id",""))
        or not re.fullmatch(r"(?:[a-f0-9]{2}:){5}[a-f0-9]{2}",info.get("mac",""))
        or not info["mac"].replace(":","").endswith(info["id"])
        or not re.fullmatch(r"[a-f0-9]{32}",info.get("challenge",""))
        or not re.fullmatch(r"04[a-f0-9]{128}",info.get("spake2",""))
        or not re.fullmatch(r"0\.3\.\d+",info.get("firmware",""))
        or int(info["firmware"].split(".")[-1]) < minimum
    ):
        raise ValueError(f"Open de beveiligde koppelmodus met CONFIG. Button+ Studio-firmware 0.3.{minimum} of nieuwer is vereist.")
    return info
