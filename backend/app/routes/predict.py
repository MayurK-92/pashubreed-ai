import os
from time import perf_counter
from uuid import uuid4

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from PIL import Image
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartException, MultiPartParser
from multipart.exceptions import MultipartParseError

router = APIRouter()


def error(status: int, code: str, message: str, request_id: str) -> JSONResponse:
    return JSONResponse({"error": dict(code=code, message=message, request_id=request_id)}, status)


@router.post("/api/predict")
async def predict(request: Request):
    started, rid = perf_counter(), str(uuid4())
    limit = int(os.environ.get("MAX_UPLOAD_MB", "8")) * 1024**2
    body_limit = limit + 65536
    if request.headers.get("content-type", "").split(";")[0].lower() != "multipart/form-data":
        return error(400, "INVALID_FILE", "A multipart image upload is required.", rid)

    async def bounded():
        received = 0
        async for chunk in request.stream():
            received += len(chunk)
            if received > body_limit:
                raise OverflowError
            yield chunk

    try:
        parser = MultiPartParser(request.headers, bounded(), max_files=1, max_fields=0)
        parser.max_file_size = parser.spool_max_size = body_limit + 1
        form = await parser.parse()
        try:
            file = form.get("image")
            formats = {"image/jpeg":"JPEG", "image/png":"PNG", "image/webp":"WEBP"}
            if not isinstance(file, UploadFile) or file.content_type not in formats:
                raise ValueError
            if file.size is None or file.size > limit:
                raise OverflowError
            with Image.open(file.file) as im:
                if im.format != formats[file.content_type] or im.width * im.height > 25_000_000:
                    raise ValueError
                if min(im.size) < 64:
                    return error(422, "LOW_QUALITY", "Photo is too small.", rid)
                if max(im.size) / min(im.size) > 32:
                    return error(422, "LOW_QUALITY", "Photo is too narrow for breed recognition.", rid)
                im.load()
                if request.app.state.model is None:
                    return error(503, "INTERNAL", "Model unavailable.", rid)
                result = await run_in_threadpool(request.app.state.model.predict, im)
        finally:
            await form.close()
    except OverflowError:
        return error(413, "FILE_TOO_LARGE", "Photo exceeds upload limit.", rid)
    except (OSError, ValueError, MultiPartException, MultipartParseError, Image.DecompressionBombError):
        return error(400, "INVALID_FILE", "Upload a valid JPEG, PNG or WebP photo.", rid)
    if result is None:
        return error(422, "NOT_BOVINE", "No cattle or buffalo detected.", rid)
    return dict(request_id=rid, latency_ms=round(1000*(perf_counter()-started)), **result)
