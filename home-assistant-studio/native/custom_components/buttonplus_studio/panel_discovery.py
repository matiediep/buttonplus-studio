"""Find untrusted Button+ pairing candidates on one local IPv4 broadcast domain."""
import asyncio
from ipaddress import IPv4Address
import secrets


class _PanelReplies(asyncio.DatagramProtocol):
    """Match only this search and derive the candidate address from the socket."""

    def __init__(self, host, network):
        """Keep one short-lived reply set, independent of the subnet size."""
        self.host = host
        self.network = network
        self.addresses = set()
        token = secrets.token_bytes(8)
        self.query = b"BP+FIND1" + token
        self.reply = b"BP+HERE1" + token

    def datagram_received(self, data, addr):
        """Discard unrelated, self, off-link and non-host packets before HTTP verification."""
        address, port = addr
        if port != 8081 or data != self.reply or address == self.host:
            return
        ip = IPv4Address(address)
        if (ip in self.network and ip not in (self.network.network_address, self.network.broadcast_address)
                and ip.is_private and not (ip.is_multicast or ip.is_loopback or ip.is_reserved or ip.is_unspecified)):
            self.addresses.add(address)


async def discover_addresses(host, network):
    """Ask the entire adapter subnet twice and keep direct checks available on socket failure."""
    if network.prefixlen in (0, 31, 32):
        return set()
    replies = _PanelReplies(host, network)
    transport = None
    try:
        transport, _ = await asyncio.get_running_loop().create_datagram_endpoint(
            lambda: replies, local_addr=(host, 0), allow_broadcast=True)
        target = (str(network.broadcast_address), 8081)
        for delay in (0.45, 0.65):
            transport.sendto(replies.query, target)
            await asyncio.sleep(delay)
    except OSError:
        pass
    finally:
        if transport:
            transport.close()
    return replies.addresses
