"""Public directory and active campus catalog endpoints."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request

from app.core.db import DatabaseManager, get_db_manager
from app.core.rate_limit import enforce_directory_rate_limit
from app.repositories.directory_repo import DirectoryRepository
from app.schemas.directory import (
    CampusPublicOut,
    PublicTaxonomyCatalogOut,
    PublicTeacherDirectoryItem,
    PublicTeacherDirectoryPage,
)

router = APIRouter()
_default_repo = DirectoryRepository()


def get_directory_repo(request: Request) -> DirectoryRepository:
    return getattr(request.app.state, "directory_repo", _default_repo)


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
    page_size: int = Query(default=20, ge=1, le=100),
    db: DatabaseManager = Depends(get_db_manager),
    repo: DirectoryRepository = Depends(get_directory_repo),
) -> PublicTeacherDirectoryPage:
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
