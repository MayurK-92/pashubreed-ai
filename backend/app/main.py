from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import Depends, FastAPI, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.inference import ROOT, Inference
from app.routes.auth import current_account, router as auth_router
from app.routes.auth import database
from app.routes.admin import breed_catalog, router as admin_router
from app.routes.scan_sync import router as scan_router
from app.routes.predict import error, router as predict_router
from app.routes.registrations import router as registration_router

from app.routes.health import router

@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        app.state.model = Inference()
    except FileNotFoundError:
        app.state.model = None
    yield


app = FastAPI(title="PashuBreed-AI", lifespan=lifespan)
app.include_router(router)
app.include_router(auth_router)
app.include_router(admin_router)
app.include_router(scan_router)
app.include_router(registration_router)
app.include_router(predict_router, dependencies=[Depends(current_account)])


@app.exception_handler(Exception)
async def internal_error(request: Request, exc: Exception):
    return error(500, "INTERNAL", "Unable to process this request.", str(uuid4()))


@app.get("/api/breeds", dependencies=[Depends(current_account)])
def breeds():
    fields = ("breed_id", "name", "species", "origin", "names", "photo")
    with database() as db:
        return {"breeds": [{key:b[key] for key in fields} for b in breed_catalog(db).values()]}


@app.get("/api/breeds/{breed_id}", dependencies=[Depends(current_account)])
def detail(breed_id: str):
    with database() as db:
        breed = breed_catalog(db, True).get(breed_id)
    if not breed:
        return error(404, "BREED_NOT_FOUND", "Unknown breed.", str(uuid4()))
    return breed


dist = ROOT / "frontend/dist"
if (dist / "index.html").is_file():
    @app.get("/login", include_in_schema=False)
    @app.get("/history", include_in_schema=False)
    @app.get("/register", include_in_schema=False)
    @app.get("/capture", include_in_schema=False)
    @app.get("/analytics", include_in_schema=False)
    @app.get("/admin", include_in_schema=False)
    @app.get("/admin/{page}", include_in_schema=False)
    @app.get("/result/{scan_id}", include_in_schema=False)
    @app.get("/breeds", include_in_schema=False)
    @app.get("/breeds/{breed_id}", include_in_schema=False)
    def frontend_route():
        return FileResponse(dist / "index.html")

    app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")
