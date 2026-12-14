"""Keep a repeatable placement response without retaining its bytes in Studio."""
import json
from tempfile import TemporaryFile
from threading import Lock
from weakref import finalize
import zlib


class DeploymentResult:
    def __init__(self, snapshot):
        packed = zlib.compress(snapshot, level=1)
        self._file = None
        self._buffer = None
        self._lock = Lock()
        try:
            file = TemporaryFile()
            try:
                file.write(packed)
                file.flush()
            except BaseException:
                file.close()
                raise
            self._file = file
            finalize(self, file.close)
        except OSError:
            self._buffer = packed

    @property
    def buffer_bytes(self):
        return len(self._buffer) if self._buffer is not None else 0

    def read(self):
        if self._file is None:
            return json.loads(zlib.decompress(self._buffer))
        with self._lock:
            self._file.seek(0)
            packed = self._file.read()
        return json.loads(zlib.decompress(packed))
