"""Tests for centralized logging configuration."""

import logging
from collections.abc import Generator
from logging.handlers import RotatingFileHandler
from pathlib import Path

import pytest

from app.core.config import Settings
from app.core.logging_config import (
    LOG_BACKUP_COUNT,
    LOG_FORMAT,
    MAX_LOG_BYTES,
    configure_logging,
)
from app.main import app


@pytest.fixture
def logging_logger(tmp_path: Path) -> Generator[tuple[logging.Logger, Path], None, None]:
    log_directory = tmp_path / "nested" / "logs"
    logger = configure_logging(
        log_level="DEBUG",
        log_directory=log_directory,
        logger_name="test.campusconnect.logging",
    )
    yield logger, log_directory

    for handler in logger.handlers[:]:
        if getattr(handler, "_campusconnect_configured", False):
            logger.removeHandler(handler)
            handler.close()


def test_log_level_can_be_configured_from_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LOG_LEVEL", "WARNING")

    assert Settings(_env_file=None).LOG_LEVEL == "WARNING"


def test_console_and_rotating_file_handlers_are_configured(
    logging_logger: tuple[logging.Logger, Path],
) -> None:
    logger, log_directory = logging_logger
    file_handlers = [
        handler
        for handler in logger.handlers
        if getattr(handler, "_campusconnect_configured", False)
        and isinstance(handler, RotatingFileHandler)
    ]
    console_handlers = [
        handler
        for handler in logger.handlers
        if getattr(handler, "_campusconnect_configured", False)
        if isinstance(handler, logging.StreamHandler)
        and not isinstance(handler, RotatingFileHandler)
    ]

    assert log_directory.is_dir()
    assert len(console_handlers) == 1
    assert len(file_handlers) == 1
    assert logger.level == logging.DEBUG
    assert console_handlers[0].formatter is not None
    assert console_handlers[0].formatter._fmt == LOG_FORMAT
    assert file_handlers[0].maxBytes == MAX_LOG_BYTES
    assert file_handlers[0].backupCount == LOG_BACKUP_COUNT
    assert file_handlers[0].encoding == "utf-8"


def test_repeated_setup_does_not_duplicate_handlers(
    logging_logger: tuple[logging.Logger, Path],
) -> None:
    logger, log_directory = logging_logger

    configured_again = configure_logging(
        log_level="INFO",
        log_directory=log_directory,
        logger_name=logger.name,
    )

    assert configured_again is logger
    assert sum(
        getattr(handler, "_campusconnect_configured", False)
        for handler in logger.handlers
    ) == 2
    assert logger.level == logging.INFO


def test_file_logging_failure_keeps_console_logging(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    not_a_directory = tmp_path / "file"
    not_a_directory.write_text("occupied", encoding="utf-8")

    logger = configure_logging(
        log_directory=not_a_directory,
        logger_name="test.campusconnect.file-fallback",
    )
    try:
        handlers = logger.handlers
        assert len(handlers) == 1
        assert isinstance(handlers[0], logging.StreamHandler)
        assert not isinstance(handlers[0], RotatingFileHandler)
        assert "File logging is unavailable" in capsys.readouterr().err
    finally:
        for handler in logger.handlers[:]:
            if getattr(handler, "_campusconnect_configured", False):
                logger.removeHandler(handler)
                handler.close()


def test_application_startup_initializes_logging(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []

    monkeypatch.setattr(
        "app.main.configure_logging", lambda level: calls.append(level)
    )
    from fastapi.testclient import TestClient

    with TestClient(app):
        pass

    assert calls == ["INFO"]
