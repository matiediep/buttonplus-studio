"""Run the shared Studio compiler without a browser process."""
import asyncio
from importlib.metadata import PackageNotFoundError, distribution
import json
from pathlib import Path

COMPONENT = Path(__file__).parent
OUTPUT_LIMIT = 8 * 1024 * 1024
COMPILE_TIMEOUT = 120
READ_ROUTES = {"/ha/media/favorites", "/ha/media/groups", "/studio/live/values"}


def node_binary():
    if not (COMPONENT / "www/native-compiler.js").is_file():
        raise ValueError("The Button+ Studio compiler is missing from this installation.")
    try:
        return distribution("nodejs-wheel-binaries").locate_file("nodejs_wheel/bin/node")
    except PackageNotFoundError as error:
        raise ValueError("The Button+ Studio compiler runtime is unavailable.") from error


async def compile_saved_design(panel, snapshot, inventory, read):
    return await _run_design_worker({"snapshot": snapshot, "inventory": inventory, "panel": panel},
                                    panel=panel, read=read)


async def separate_legacy_pages(state, icons):
    """Run the same ownership conversion as the two Node controllers in the isolated worker."""
    return await _run_design_worker({"state": state, "customIcons": icons, "separatePages": True})


async def validate_draft(state, icons):
    return await _run_design_worker({"state": state, "customIcons": icons})


async def _run_design_worker(message, *, panel=None, read=None):
    entry = COMPONENT / "saved_design.cjs"
    executable = await asyncio.to_thread(node_binary)
    try:
        process = await asyncio.create_subprocess_exec(
            str(executable), "--permission", f"--allow-fs-read={entry}",
            f"--allow-fs-read={COMPONENT / 'www'}", "--max-old-space-size=256", str(entry),
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL, env={}, limit=OUTPUT_LIMIT,
        )
    except OSError as error:
        raise ValueError("The Button+ Studio compiler runtime could not start.") from error

    async def send(value):
        process.stdin.write(json.dumps(value, separators=(",", ":"), ensure_ascii=True).encode() + b"\n")
        await process.stdin.drain()

    try:
        async with asyncio.timeout(COMPILE_TIMEOUT):
            await send(message)
            while line := await process.stdout.readline():
                message = json.loads(line)
                if request := message.get("request"):
                    method, route, body = request["method"], request["route"], request["body"]
                    if (read is None or method != "POST" or route not in READ_ROUTES
                            or (route.startswith("/ha/media/") and body.get("panelId") != panel)
                            or body.get("resetPanel") is not None):
                        raise ValueError("The design compiler requested an unsupported operation.")
                    try:
                        result = await read(method, route, body)
                    except Exception as error:
                        await send({"error": str(error) or "The requested source data is unavailable."})
                    else:
                        await send({"result": result})
                    continue
                if error := message.get("error"):
                    raise ValueError(error)
                if read is None and isinstance(message.get("validatedState"), dict):
                    process.stdin.close()
                    if await process.wait() == 0:
                        return message["validatedState"]
                if (placement := message.get("placement")) and placement.get("panelId") == panel:
                    process.stdin.close()
                    if await process.wait() == 0:
                        return placement
                break
            raise ValueError("The Button+ Studio compiler did not return a panel design.")
    except TimeoutError as error:
        raise ValueError("The saved design could not be compiled in time.") from error
    finally:
        if process.returncode is None:
            try:
                process.kill()
            except ProcessLookupError:
                pass
        await process.wait()
