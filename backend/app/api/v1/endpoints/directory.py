"""Public directory, active campus catalog, and public teacher timetable endpoints."""

from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status

from app.core.db import DatabaseManager, get_db_manager
from app.core.rate_limit import enforce_directory_rate_limit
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


def get_directory_repo(request: Request) -> DirectoryRepository:
    return getattr(request.app.state, "directory_repo", _default_repo)


def get_timetable_repo(request: Request) -> TimetableRepository:
    return getattr(request.app.state, "timetable_repo", _default_timetable_repo)


@router.get(
    "/campuses",
    response_model=list[CampusPublicOut],
    tags=["Catalog"],
    summary="List active campuses",
    dependencies=[Depends(enforce_directory_rate_limit)],
)
async def list_campuses(
    db: DatabaseManager = Depends(get_db_manager),
    repo: DirectoryRepository = Depends(get_directory_repo),
) -> list[CampusPublicOut]:
    async with db.directory_transaction() as conn:
        return await repo.list_campuses(conn)


@router.get(
    "/catalog/taxonomy",
    response_model=PublicTaxonomyCatalogOut,
    tags=["Catalog"],
    summary="Get active public taxonomy for directory filters",
    dependencies=[Depends(enforce_directory_rate_limit)],
)
async def get_public_taxonomy(
    campus_slug: str | None = Query(default=None, max_length=100),
    db: DatabaseManager = Depends(get_db_manager),
    repo: DirectoryRepository = Depends(get_directory_repo),
) -> PublicTaxonomyCatalogOut:
    async with db.directory_transaction() as conn:
        return await repo.get_public_taxonomy(conn, campus_slug=campus_slug)


@router.get(
    "/teachers",
    response_model=PublicTeacherDirectoryPage,
    tags=["Teachers"],
    summary="Search and browse published teacher profiles",
    dependencies=[Depends(enforce_directory_rate_limit)],
)
async def list_teachers(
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


@router.get(
    "/teachers/{teacher_id}",
    response_model=PublicTeacherDirectoryItem,
    tags=["Teachers"],
    summary="Get a single published teacher profile",
    dependencies=[Depends(enforce_directory_rate_limit)],
)
async def get_teacher(
    teacher_id: UUID,
    db: DatabaseManager = Depends(get_db_manager),
    repo: DirectoryRepository = Depends(get_directory_repo),
) -> PublicTeacherDirectoryItem:
    async with db.directory_transaction() as conn:
        return await repo.get_teacher_by_id(conn, teacher_id=teacher_id)


@router.get(
    "/teachers/{teacher_id}/timetable",
    response_model=PublicTeacherTimetableOut,
    tags=["Teachers"],
    summary="Get a teacher's published weekly timetable (public allowlist incl. building & room)",
    dependencies=[Depends(enforce_directory_rate_limit)],
)
async def get_teacher_timetable(
    teacher_id: UUID,
    response: Response,
    week_date: date | None = Query(default=None),
    db: DatabaseManager = Depends(get_db_manager),
    repo: TimetableRepository = Depends(get_timetable_repo),
) -> PublicTeacherTimetableOut:
    response.headers["Cache-Control"] = "no-store"
    async with db.directory_transaction() as conn:
        return await repo.get_public_teacher_timetable(
            conn, teacher_id=teacher_id, week_date=week_date
        )


@router.get(
    "/timetables/overview",
    response_model=PublicCampusTimetableOverviewOut,
    tags=["Teachers"],
    summary="Get campus-wide daily classes and free slots overview (public allowlist)",
    dependencies=[Depends(enforce_directory_rate_limit)],
)
async def get_campus_timetable_overview(
    response: Response,
    campus_slug: str | None = Query(default=None, max_length=100),
    day_of_week: DayOfWeek | None = Query(default=None),
    department: str | None = Query(default=None, max_length=200),
    db: DatabaseManager = Depends(get_db_manager),
    repo: TimetableRepository = Depends(get_timetable_repo),
) -> PublicCampusTimetableOverviewOut:
    response.headers["Cache-Control"] = "no-store"
    async with db.directory_transaction() as conn:
        return await repo.get_public_campus_timetable_overview(
            conn,
            campus_slug=campus_slug,
            day_of_week=day_of_week,
            department=department,
        )
