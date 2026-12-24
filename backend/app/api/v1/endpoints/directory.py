"""Public directory, active campus catalog, and public teacher timetable endpoints."""

from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status

from app.core.cache import AsyncTTLCache
from app.core.config import settings
from app.core.db import DatabaseManager, get_db_manager
from app.core.rate_limit import enforce_directory_rate_limit
from app.repositories.availability_repo import (
    AvailabilityRepository,
    TeacherAvailabilityOut,
)
from app.repositories.directory_repo import DirectoryRepository
from app.repositories.timetable_repo import TimetableRepository
from app.schemas.directory import (
    CampusPublicOut,
    PublicTaxonomyCatalogOut,
    PublicTeacherDirectoryItem,
    PublicTeacherDirectoryPage,
)
from app.schemas.timetable import (
    DayOfWeek,
    PublicCampusTimetableOverviewOut,
    PublicTeacherTimetableOut,
)

router = APIRouter()
_default_repo = DirectoryRepository()
_default_timetable_repo = TimetableRepository()
_default_availability_repo = AvailabilityRepository()
_public_cache = AsyncTTLCache(max_entries=settings.PUBLIC_CACHE_MAX_ENTRIES)

_CATALOG_TTL_SECONDS = 60.0
_DIRECTORY_TTL_SECONDS = 15.0
_TIMETABLE_TTL_SECONDS = 15.0


def get_directory_repo(request: Request) -> DirectoryRepository:
    return getattr(request.app.state, "directory_repo", _default_repo)


def get_timetable_repo(request: Request) -> TimetableRepository:
    return getattr(request.app.state, "timetable_repo", _default_timetable_repo)


def _should_use_cache(request: Request, repo_attr: str) -> bool:
    """Bypass process cache when tests inject custom repositories on app.state."""
    return not hasattr(request.app.state, repo_attr)


@router.get(
    "/campuses",
    response_model=list[CampusPublicOut],
    tags=["Catalog"],
    summary="List active campuses",
    dependencies=[Depends(enforce_directory_rate_limit)],
)
async def list_campuses(
    request: Request,
    response: Response,
    db: DatabaseManager = Depends(get_db_manager),
    repo: DirectoryRepository = Depends(get_directory_repo),
) -> list[CampusPublicOut]:
    response.headers["Cache-Control"] = "public, max-age=30, s-maxage=60, stale-while-revalidate=120"

    async def _load() -> list[CampusPublicOut]:
        async with db.directory_transaction() as conn:
            return await repo.list_campuses(conn)

    if not _should_use_cache(request, "directory_repo"):
        return await _load()
    return await _public_cache.get_or_load("campuses", _CATALOG_TTL_SECONDS, _load)


@router.get(
    "/catalog/taxonomy",
    response_model=PublicTaxonomyCatalogOut,
    tags=["Catalog"],
    summary="Get active public taxonomy for directory filters",
    dependencies=[Depends(enforce_directory_rate_limit)],
)
async def get_public_taxonomy(
    request: Request,
    response: Response,
    campus_slug: str | None = Query(default=None, max_length=100),
    db: DatabaseManager = Depends(get_db_manager),
    repo: DirectoryRepository = Depends(get_directory_repo),
) -> PublicTaxonomyCatalogOut:
    response.headers["Cache-Control"] = "public, max-age=30, s-maxage=60, stale-while-revalidate=120"

    async def _load() -> PublicTaxonomyCatalogOut:
        async with db.directory_transaction() as conn:
            return await repo.get_public_taxonomy(conn, campus_slug=campus_slug)

    if not _should_use_cache(request, "directory_repo"):
        return await _load()
    cache_key = f"taxonomy:{(campus_slug or '').strip().lower()}"
    return await _public_cache.get_or_load(cache_key, _CATALOG_TTL_SECONDS, _load)


@router.get(
    "/teachers",
    response_model=PublicTeacherDirectoryPage,
    tags=["Teachers"],
    summary="Search and browse published teacher profiles",
    dependencies=[Depends(enforce_directory_rate_limit)],
)
async def list_teachers(
    request: Request,
    response: Response,
    q: str | None = Query(default=None, max_length=200),
    campus_slug: str | None = Query(default=None, max_length=100),
    department: str | None = Query(default=None, max_length=200),
    designation: str | None = Query(default=None, max_length=200),
    subject: str | None = Query(default=None, max_length=200),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=20),
    db: DatabaseManager = Depends(get_db_manager),
    repo: DirectoryRepository = Depends(get_directory_repo),
) -> PublicTeacherDirectoryPage:
    if q is not None and 0 < len(q.strip()) < 2:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Search query must contain at least 2 characters.",
        )
    response.headers["Cache-Control"] = "public, max-age=15, s-maxage=30, stale-while-revalidate=60"

    async def _load() -> PublicTeacherDirectoryPage:
        async with db.directory_transaction() as conn:
            return await repo.search_teachers(
                conn,
                q=q,
                campus_slug=campus_slug,
                department=department,
                designation=designation,
                subject=subject,
                page=page,
                page_size=page_size,
            )

    if not _should_use_cache(request, "directory_repo"):
        return await _load()
    cache_key = (
        f"teachers:{(q or '').strip().lower()}|{(campus_slug or '').strip().lower()}"
        f"|{(department or '').strip().lower()}|{(designation or '').strip().lower()}"
        f"|{(subject or '').strip().lower()}|{page}|{page_size}"
    )
    return await _public_cache.get_or_load(cache_key, _DIRECTORY_TTL_SECONDS, _load)


@router.get(
    "/teachers/{teacher_id}",
    response_model=PublicTeacherDirectoryItem,
    tags=["Teachers"],
    summary="Get a single published teacher profile",
    dependencies=[Depends(enforce_directory_rate_limit)],
)
async def get_teacher(
    teacher_id: UUID,
    request: Request,
    response: Response,
    db: DatabaseManager = Depends(get_db_manager),
    repo: DirectoryRepository = Depends(get_directory_repo),
) -> PublicTeacherDirectoryItem:
    response.headers["Cache-Control"] = "public, max-age=15, s-maxage=30, stale-while-revalidate=60"

    async def _load() -> PublicTeacherDirectoryItem:
        async with db.directory_transaction() as conn:
            return await repo.get_teacher_by_id(conn, teacher_id=teacher_id)

    if not _should_use_cache(request, "directory_repo"):
        return await _load()
    return await _public_cache.get_or_load(
        f"teacher:{teacher_id}", _DIRECTORY_TTL_SECONDS, _load
    )


@router.get(
    "/teachers/{teacher_id}/availability",
    response_model=TeacherAvailabilityOut,
    tags=["Teachers"],
    summary="Get a teacher's live availability status (auto-expires cleanly)",
    dependencies=[Depends(enforce_directory_rate_limit)],
)
async def get_teacher_availability(
    teacher_id: UUID,
    request: Request,
    response: Response,
    db: DatabaseManager = Depends(get_db_manager),
) -> TeacherAvailabilityOut:
    response.headers["Cache-Control"] = "public, max-age=10, s-maxage=15, stale-while-revalidate=30"
    repo: AvailabilityRepository = getattr(
        request.app.state, "availability_repo", _default_availability_repo
    )
    async with db.directory_transaction() as conn:
        return await repo.get_public_availability(conn, teacher_id=teacher_id)


@router.get(
    "/teachers/{teacher_id}/timetable",
    response_model=PublicTeacherTimetableOut,
    tags=["Teachers"],
    summary="Get a teacher's published weekly timetable (public allowlist incl. building & room)",
    dependencies=[Depends(enforce_directory_rate_limit)],
)
async def get_teacher_timetable(
    teacher_id: UUID,
    request: Request,
    response: Response,
    week_date: date | None = Query(default=None),
    db: DatabaseManager = Depends(get_db_manager),
    repo: TimetableRepository = Depends(get_timetable_repo),
) -> PublicTeacherTimetableOut:
    response.headers["Cache-Control"] = "public, max-age=15, s-maxage=30, stale-while-revalidate=60"

    async def _load() -> PublicTeacherTimetableOut:
        async with db.directory_transaction() as conn:
            return await repo.get_public_teacher_timetable(
                conn, teacher_id=teacher_id, week_date=week_date
            )

    if not _should_use_cache(request, "timetable_repo"):
        return await _load()
    week_key = week_date.isoformat() if week_date else "current"
    return await _public_cache.get_or_load(
        f"timetable:{teacher_id}:{week_key}", _TIMETABLE_TTL_SECONDS, _load
    )


@router.get(
    "/timetables/overview",
    response_model=PublicCampusTimetableOverviewOut,
    tags=["Teachers"],
    summary="Get campus-wide daily classes and free slots overview (public allowlist)",
    dependencies=[Depends(enforce_directory_rate_limit)],
)
async def get_campus_timetable_overview(
    request: Request,
    response: Response,
    campus_slug: str | None = Query(default=None, max_length=100),
    day_of_week: DayOfWeek | None = Query(default=None),
    department: str | None = Query(default=None, max_length=200),
    db: DatabaseManager = Depends(get_db_manager),
    repo: TimetableRepository = Depends(get_timetable_repo),
) -> PublicCampusTimetableOverviewOut:
    response.headers["Cache-Control"] = "public, max-age=15, s-maxage=30, stale-while-revalidate=60"

    async def _load() -> PublicCampusTimetableOverviewOut:
        async with db.directory_transaction() as conn:
            return await repo.get_public_campus_timetable_overview(
                conn,
                campus_slug=campus_slug,
                day_of_week=day_of_week,
                department=department,
            )

    if not _should_use_cache(request, "timetable_repo"):
        return await _load()
    cache_key = (
        f"timetable_overview:{(campus_slug or '').strip().lower()}"
        f"|{day_of_week or ''}|{(department or '').strip().lower()}"
    )
    return await _public_cache.get_or_load(cache_key, _TIMETABLE_TTL_SECONDS, _load)
