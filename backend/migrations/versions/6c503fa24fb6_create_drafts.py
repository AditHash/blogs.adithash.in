"""Create drafts

Revision ID: 6c503fa24fb6
Revises: 608af85d90e2
Create Date: 2026-12-23 18:49:39.284772

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = '6c503fa24fb6'
down_revision: Union[str, Sequence[str], None] = '608af85d90e2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table('drafts',
    sa.Column('post_id', sa.Uuid(), nullable=False),
    sa.Column('title', sa.Text(), nullable=False),
    sa.Column('description', sa.Text(), nullable=False),
    sa.Column('body_markdown', sa.Text(), nullable=False),
    sa.Column('tags', postgresql.ARRAY(sa.Text()), nullable=False),
    sa.Column('version', sa.Integer(), nullable=False),
    sa.Column('saved_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('version > 0', name=op.f('ck_drafts_version_positive')),
    sa.ForeignKeyConstraint(['post_id'], ['posts.id'], name=op.f('fk_drafts_post_id_posts')),
    sa.PrimaryKeyConstraint('post_id', name=op.f('pk_drafts'))
    )
    op.create_index(op.f('ix_drafts_saved_at'), 'drafts', ['saved_at'], unique=False)
    op.alter_column('posts', 'slug',
               existing_type=sa.TEXT(),
               nullable=True)
    op.create_check_constraint(
        'published_has_slug', 'posts', 'first_published_at IS NULL OR slug IS NOT NULL'
    )

    # Existing revisions need a value, so add the column with a default, then remove the default.
    op.add_column(
        'revisions', sa.Column('draft_version', sa.Integer(), server_default='1', nullable=False)
    )
    op.alter_column('revisions', 'draft_version', server_default=None)

    # Every post must have a draft. Start existing posts from their latest revision.
    op.execute("""
        INSERT INTO drafts (post_id, title, description, body_markdown, tags, version)
        SELECT DISTINCT ON (post_id) post_id, title, description, body_markdown, '{}'::text[], 1
        FROM revisions
        ORDER BY post_id, number DESC
    """)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('revisions', 'draft_version')
    op.drop_constraint(op.f('ck_posts_published_has_slug'), 'posts', type_='check')
    op.alter_column('posts', 'slug',
               existing_type=sa.TEXT(),
               nullable=False)
    op.drop_index(op.f('ix_drafts_saved_at'), table_name='drafts')
    op.drop_table('drafts')
