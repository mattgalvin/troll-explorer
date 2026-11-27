from alembic import context

from app.auth import models  # noqa: F401  (registers the tables)
from app.config import get_settings
from app.db import Base, build_engine
from app.lightroom import models as lightroom_models  # noqa: F401
from app.trolls import models as troll_models  # noqa: F401  (includes visits)

# Tests pass their own database address; otherwise it comes from the settings
url = context.config.get_main_option("sqlalchemy.url") or get_settings().database_url

if context.is_offline_mode():
    context.configure(url=url, target_metadata=Base.metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()
else:
    engine = build_engine(url)
    with engine.connect() as connection:
        if engine.dialect.name == "sqlite":
            # Rebuilding a table drops the old one, which foreign keys would forbid. The
            # setting only takes effect outside a transaction.
            connection.exec_driver_sql("PRAGMA foreign_keys=OFF")
            connection.commit()
        context.configure(
            connection=connection, target_metadata=Base.metadata, render_as_batch=True
        )
        with context.begin_transaction():
            context.run_migrations()
            if engine.dialect.name == "sqlite":
                broken = connection.exec_driver_sql("PRAGMA foreign_key_check").fetchall()
                if broken:
                    raise RuntimeError("The migration would break references between rows")
    engine.dispose()
