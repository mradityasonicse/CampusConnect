"""Read-only repository for the allowlisted public teacher directory and catalog."""

from uuid import UUID

from fastapi import HTTPException, status

from app.core.config import settings
from app.core.db import AsyncDBConnection
from app.schemas.directory import (
    CampusPublicOut,
    PublicTaxonomyCatalogOut,
    PublicTeacherDirectoryItem,
    PublicTeacherDirectoryPage,
    TaxonomyItemPublicOut,
)
from app.utils.pagination import build_pagination_metadata


def _resolve_photo_url(object_key: str | None) -> str | None:
    if not object_key:
        return None
    cleaned = object_key.strip()
    if not cleaned or ".." in cleaned or "://" in cleaned or cleaned.startswith("/"):
        return None
    if settings.STORAGE_PUBLIC_BASE_URL:
        base = settings.STORAGE_PUBLIC_BASE_URL.rstrip("/")
    elif settings.SUPABASE_URL:
        bucket = settings.STORAGE_PHOTOS_BUCKET.strip("/") or "faculty-photos"
        base = f"{settings.SUPABASE_URL.rstrip('/')}/storage/v1/object/public/{bucket}"
    else:
        return None
    return f"{base}/{cleaned.lstrip('/')}"


def _map_directory_row(row: dict[str, object]) -> PublicTeacherDirectoryItem:
    return PublicTeacherDirectoryItem.model_validate(
        {
            "id": row["profile_id"],
            "campus_slug": row["campus_slug"],
            "campus_name": row["campus_name"],
            "full_name": row["full_name"],
            "photo_url": _resolve_photo_url(
                row["profile_photo_object_key"]
                if isinstance(row["profile_photo_object_key"], str)
                else None
            ),
            "designation": row["designation"],
            "department": row["department"],
            "educational_qualifications": row["educational_qualifications"],
            "subjects": list(row["subjects"] or []),
            "biography": row["biography"],
            "updated_at": row["updated_at"],
        }
    )


class DirectoryRepository:
    """Queries ONLY allowlisted public views with no access to PII or drafts."""

    async def list_campuses(
        self, conn: AsyncDBConnection
    ) -> list[CampusPublicOut]:
        cur = await conn.execute(
            """
            SELECT id, name, slug, timezone, teacher_invites_only, operating_days
              FROM campus_private.public_campus_catalog
             ORDER BY lower(btrim(name)) ASC
            """
        )
        rows = await cur.fetchall()
        return [CampusPublicOut.model_validate(row) for row in rows]

    async def get_public_taxonomy(
        self, conn: AsyncDBConnection, *, campus_slug: str | None = None
    ) -> PublicTaxonomyCatalogOut:
        if campus_slug:
            campus_cur = await conn.execute(
                """
                SELECT id, name, slug, timezone, teacher_invites_only, operating_days
                  FROM campus_private.public_campus_catalog
                 WHERE slug = %s
                 LIMIT 1
                """,
                (campus_slug.strip().lower(),),
            )
        else:
            campus_cur = await conn.execute(
                """
                SELECT id, name, slug, timezone, teacher_invites_only, operating_days
                  FROM campus_private.public_campus_catalog
                 ORDER BY lower(btrim(name)) ASC
                 LIMIT 1
                """
            )
        campus_row = await campus_cur.fetchone()
        if not campus_row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Active campus not found.",
            )
        campus = CampusPublicOut.model_validate(campus_row)

        dept_cur = await conn.execute(
            """
            SELECT id, campus_id, name, code
              FROM campus_private.public_taxonomy_departments
             WHERE campus_id = %s
             ORDER BY lower(btrim(name)) ASC
            """,
            (campus.id,),
        )
        desig_cur = await conn.execute(
            """
            SELECT id, campus_id, name, code
              FROM campus_private.public_taxonomy_designations
             WHERE campus_id = %s
             ORDER BY lower(btrim(name)) ASC
            """,
            (campus.id,),
        )
        subj_cur = await conn.execute(
            """
            SELECT id, campus_id, department_id, name, code
              FROM campus_private.public_taxonomy_subjects
             WHERE campus_id = %s
             ORDER BY lower(btrim(name)) ASC
            """,
            (campus.id,),
        )
        return PublicTaxonomyCatalogOut(
            campus=campus,
            departments=[
                TaxonomyItemPublicOut.model_validate(r) for r in await dept_cur.fetchall()
            ],
            designations=[
                TaxonomyItemPublicOut.model_validate(r) for r in await desig_cur.fetchall()
            ],
            subjects=[
                TaxonomyItemPublicOut.model_validate(r) for r in await subj_cur.fetchall()
            ],
        )

    async def search_teachers(
        self,
        conn: AsyncDBConnection,
        *,
        q: str | None = None,
        campus_slug: str | None = None,
        department: str | None = None,
        designation: str | None = None,
        subject: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> PublicTeacherDirectoryPage:
        clauses: list[str] = []
        params: list[object] = []

        if campus_slug and campus_slug.strip():
            clauses.append("campus_slug = %s")
            params.append(campus_slug.strip().lower())
        if department and department.strip():
            clauses.append("lower(btrim(department)) = lower(btrim(%s))")
            params.append(department.strip())
        if designation and designation.strip():
            clauses.append("lower(btrim(designation)) = lower(btrim(%s))")
            params.append(designation.strip())
        if subject and subject.strip():
            clauses.append(
                """
                EXISTS (
                  SELECT 1 FROM unnest(subjects) AS subj
                   WHERE lower(btrim(subj)) = lower(btrim(%s))
                )
                """
            )
            params.append(subject.strip())
        if q and q.strip():
            pattern = f"%{q.strip()}%"
            clauses.append(
                """
                (
                  full_name ILIKE %s
                  OR COALESCE(designation, '') ILIKE %s
                  OR COALESCE(department, '') ILIKE %s
                  OR EXISTS (
                    SELECT 1 FROM unnest(subjects) AS subj
                     WHERE subj ILIKE %s
                  )
                )
                """
            )
            params.extend([pattern, pattern, pattern, pattern])

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        count_cur = await conn.execute(
            f"SELECT COUNT(*) AS total FROM campus_private.public_teacher_directory {where_sql}",
            tuple(params),
        )
        total_row = await count_cur.fetchone()
        total = int(total_row["total"]) if total_row else 0

        offset = (page - 1) * page_size
        list_cur = await conn.execute(
            f"""
            SELECT profile_id, campus_id, campus_slug, campus_name,
                   full_name, profile_photo_object_key, designation, department,
                   educational_qualifications, subjects, biography, updated_at
              FROM campus_private.public_teacher_directory
              {where_sql}
             ORDER BY lower(btrim(full_name)) ASC, profile_id ASC
             LIMIT %s OFFSET %s
            """,
            (*params, page_size, offset),
        )
        rows = await list_cur.fetchall()
        return PublicTeacherDirectoryPage(
            items=[_map_directory_row(row) for row in rows],
            pagination=build_pagination_metadata(
                page=page, page_size=page_size, total=total
            ),
        )

    async def get_teacher_by_id(
        self, conn: AsyncDBConnection, *, teacher_id: UUID
    ) -> PublicTeacherDirectoryItem:
        cur = await conn.execute(
            """
            SELECT profile_id, campus_id, campus_slug, campus_name,
                   full_name, profile_photo_object_key, designation, department,
                   educational_qualifications, subjects, biography, updated_at
              FROM campus_private.public_teacher_directory
             WHERE profile_id = %s
             LIMIT 1
            """,
            (teacher_id,),
        )
        row = await cur.fetchone()
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Teacher profile not found.",
            )
        return _map_directory_row(row)
