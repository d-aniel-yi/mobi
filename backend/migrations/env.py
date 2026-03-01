from logging.config import fileConfig
import logging
from sqlalchemy import engine_from_config
from sqlalchemy import pool

from alembic import context

import os
import sys

# Add the project directory to the Python path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# Import the app's models and configuration
from app.db.models import Base
from app.core.config import get_settings

settings = get_settings()
logger = logging.getLogger("alembic")

# Set up logging
logger.info(f"Using database type: {settings.DB_TYPE}")
if settings.DB_TYPE.lower() == "sqlite":
    logger.info(f"SQLite database path: {settings.SQLITE_DB}")
else:
    logger.info(f"PostgreSQL database: {settings.POSTGRES_SERVER}:{settings.POSTGRES_PORT}/{settings.POSTGRES_DB}")

# this is the Alembic Config object, which provides
# access to the values within the .ini file in use.
config = context.config

# Override the SQLAlchemy URL with the one from our application settings
config.set_main_option("sqlalchemy.url", settings.get_database_url)

# Interpret the config file for Python logging.
# This line sets up loggers basically.
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# add your model's MetaData object here
# for 'autogenerate' support
# from myapp import mymodel
# target_metadata = mymodel.Base.metadata
target_metadata = Base.metadata

# other values from the config, defined by the needs of env.py,
# can be acquired:
# my_important_option = config.get_main_option("my_important_option")
# ... etc.

# Custom function to include the schema in PostgreSQL if configured
def include_object(object, name, type_, reflected, compare_to):
    if settings.DB_TYPE.lower() == "postgresql" and settings.POSTGRES_SCHEMA:
        if type_ == "table":
            return object.schema == settings.POSTGRES_SCHEMA
    return True

def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode.

    This configures the context with just a URL
    and not an Engine, though an Engine is acceptable
    here as well.  By skipping the Engine creation
    we don't even need a DBAPI to be available.

    Calls to context.execute() here emit the given string to the
    script output.

    """
    url = config.get_main_option("sqlalchemy.url")
    
    context_config = {
        "url": url,
        "target_metadata": target_metadata,
        "literal_binds": True,
        "dialect_opts": {"paramstyle": "named"},
    }
    
    # Add schema-specific configuration for PostgreSQL
    if settings.DB_TYPE.lower() == "postgresql" and settings.POSTGRES_SCHEMA:
        context_config["include_schemas"] = True
        context_config["include_object"] = include_object
    
    context.configure(**context_config)

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode.

    In this scenario we need to create an Engine
    and associate a connection with the context.

    """
    # Configure engine based on database type
    engine_config = config.get_section(config.config_ini_section, {})
    
    if settings.DB_TYPE.lower() == "sqlite":
        engine_config["sqlalchemy.url"] = settings.get_database_url
    else:
        # PostgreSQL-specific configuration
        engine_config["sqlalchemy.url"] = settings.get_database_url
    
    connectable = engine_from_config(
        engine_config,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:
        context_config = {
            "connection": connection, 
            "target_metadata": target_metadata
        }
        
        # Add schema-specific configuration for PostgreSQL
        if settings.DB_TYPE.lower() == "postgresql" and settings.POSTGRES_SCHEMA:
            context_config["include_schemas"] = True
            context_config["include_object"] = include_object
        
        context.configure(**context_config)

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
