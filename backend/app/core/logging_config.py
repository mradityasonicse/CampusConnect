"""Central logging configuration for the CampusConnect backend."""

import logging
from logging.handlers import RotatingFileHandler
from pathlib import Path

from app.core.config import settings


LOG_FORMAT = "%(asctime)s | %(levelname)s | %(name)s | %(message)s"
LOG_DATE_FORMAT = "%Y-%m-%d %H:%M:%S"
MAX_LOG_BYTES = 5 * 1024 * 1024
LOG_BACKUP_COUNT = 5
LOGGER_NAME = "campusconnect"
_CONFIGURED_HANDLER_ATTRIBUTE = "_campusconnect_configured"
_LOG_LEVELS = {
    "DEBUG": logging.DEBUG,
    "INFO": logging.INFO,
    "WARNING": logging.WARNING,
    "ERROR": logging.ERROR,
    "CRITICAL": logging.CRITICAL,
}


def configure_logging(
    log_level: str | None = None,
    log_directory: Path | None = None,
    *,
    logger_name: str = LOGGER_NAME,
) -> logging.Logger:
    """Configure console and rotating file logging for the application.

    File logging is optional at runtime: if the directory or log file cannot be
    prepared, the logger continues with its console handler.
    """

    selected_level = (log_level or settings.LOG_LEVEL).upper()
    if selected_level not in _LOG_LEVELS:
        choices = ", ".join(_LOG_LEVELS)
        raise ValueError(f"Unsupported log level {selected_level!r}; choose {choices}.")

    logger = logging.getLogger(logger_name)
    logger.setLevel(_LOG_LEVELS[selected_level])
    logger.propagate = False

    for handler in logger.handlers[:]:
        if getattr(handler, _CONFIGURED_HANDLER_ATTRIBUTE, False):
            logger.removeHandler(handler)
            handler.close()

    formatter = logging.Formatter(fmt=LOG_FORMAT, datefmt=LOG_DATE_FORMAT)
    console_handler = logging.StreamHandler()
    console_handler.setLevel(_LOG_LEVELS[selected_level])
    console_handler.setFormatter(formatter)
    setattr(console_handler, _CONFIGURED_HANDLER_ATTRIBUTE, True)
    logger.addHandler(console_handler)

    destination = log_directory or Path(__file__).resolve().parents[2] / "logs"
    try:
        destination.mkdir(parents=True, exist_ok=True)
        file_handler = RotatingFileHandler(
            destination / "campusconnect.log",
            maxBytes=MAX_LOG_BYTES,
            backupCount=LOG_BACKUP_COUNT,
            encoding="utf-8",
        )
    except OSError as exc:
        logger.warning(
            "File logging is unavailable (%s); continuing with console logging.",
            type(exc).__name__,
        )
    else:
        file_handler.setLevel(_LOG_LEVELS[selected_level])
        file_handler.setFormatter(formatter)
        setattr(file_handler, _CONFIGURED_HANDLER_ATTRIBUTE, True)
        logger.addHandler(file_handler)

    return logger
