"""Add images, search, featured posts and page refreshes

Revision ID: 566a4477aa07
Revises: 0643f39597ed
Create Date: 2026-12-23 19:08:13.292332

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = '566a4477aa07'
down_revision: Union[str, Sequence[str], None] = '0643f39597ed'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table('cache_refreshes',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('tags', postgresql.ARRAY(sa.Text()), nullable=False),
    sa.Column('attempts', sa.Integer(), server_default='0', nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('next_attempt_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_cache_refreshes'))
    )
    op.create_index('ix_cache_refreshes_waiting', 'cache_refreshes', ['created_at'], unique=False, postgresql_where=sa.text('completed_at IS NULL'))
    op.create_table('rate_limits',
    sa.Column('key', sa.Text(), nullable=False),
    sa.Column('window_start', sa.DateTime(timezone=True), nullable=False),
    sa.Column('count', sa.Integer(), nullable=False),
    sa.PrimaryKeyConstraint('key', 'window_start', name=op.f('pk_rate_limits'))
    )
    op.create_table('media',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('author_id', sa.Uuid(), nullable=False),
    sa.Column('status', sa.Text(), nullable=False),
    sa.Column('staged', sa.Boolean(), nullable=False),
    sa.Column('width', sa.Integer(), nullable=True),
    sa.Column('height', sa.Integer(), nullable=True),
    sa.Column('variants', postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'{}'"), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("status <> 'ready' OR (coalesce(width, 0) > 0 AND coalesce(height, 0) > 0)", name=op.f('ck_media_ready_has_dimensions')),
    sa.CheckConstraint("status IN ('pending', 'ready', 'failed')", name=op.f('ck_media_known_status')),
    sa.ForeignKeyConstraint(['author_id'], ['authors.id'], name=op.f('fk_media_author_id_authors')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_media'))
    )
    op.create_index(op.f('ix_media_author_id'), 'media', ['author_id'], unique=False)
    op.create_index(op.f('ix_media_created_at'), 'media', ['created_at'], unique=False)
    op.create_table('draft_media',
    sa.Column('post_id', sa.Uuid(), nullable=False),
    sa.Column('media_id', sa.Uuid(), nullable=False),
    sa.ForeignKeyConstraint(['media_id'], ['media.id'], name=op.f('fk_draft_media_media_id_media')),
    sa.ForeignKeyConstraint(['post_id'], ['posts.id'], name=op.f('fk_draft_media_post_id_posts')),
    sa.PrimaryKeyConstraint('post_id', 'media_id', name=op.f('pk_draft_media'))
    )
    op.create_index(op.f('ix_draft_media_media_id'), 'draft_media', ['media_id'], unique=False)
    op.create_table('revision_media',
    sa.Column('revision_id', sa.Uuid(), nullable=False),
    sa.Column('media_id', sa.Uuid(), nullable=False),
    sa.ForeignKeyConstraint(['media_id'], ['media.id'], name=op.f('fk_revision_media_media_id_media')),
    sa.ForeignKeyConstraint(['revision_id'], ['revisions.id'], name=op.f('fk_revision_media_revision_id_revisions')),
    sa.PrimaryKeyConstraint('revision_id', 'media_id', name=op.f('pk_revision_media'))
    )
    op.create_index(op.f('ix_revision_media_media_id'), 'revision_media', ['media_id'], unique=False)
    op.add_column('drafts', sa.Column('cover_media_id', sa.Uuid(), nullable=True))
    op.add_column('drafts', sa.Column('cover_alt', sa.Text(), server_default='', nullable=False))
    op.create_foreign_key(op.f('fk_drafts_cover_media_id_media'), 'drafts', 'media', ['cover_media_id'], ['id'])
    op.add_column('posts', sa.Column('featured', sa.Boolean(), server_default=sa.text('false'), nullable=False))
    op.create_index('ix_posts_featured', 'posts', ['featured'], unique=True, postgresql_where=sa.text('featured'))
    op.add_column('revisions', sa.Column('cover_media_id', sa.Uuid(), nullable=True))
    op.add_column('revisions', sa.Column('cover_alt', sa.Text(), server_default='', nullable=False))
    op.add_column('revisions', sa.Column('search_vector', postgresql.TSVECTOR(), sa.Computed("setweight(to_tsvector('english'::regconfig, title), 'A') || setweight(to_tsvector('english'::regconfig, description), 'B') || to_tsvector('english'::regconfig, left(body_markdown, 200000))", persisted=True), nullable=False))
    op.create_index('ix_revisions_search_vector', 'revisions', ['search_vector'], unique=False, postgresql_using='gin')
    op.create_foreign_key(op.f('fk_revisions_cover_media_id_media'), 'revisions', 'media', ['cover_media_id'], ['id'])


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint(op.f('fk_revisions_cover_media_id_media'), 'revisions', type_='foreignkey')
    op.drop_index('ix_revisions_search_vector', table_name='revisions', postgresql_using='gin')
    op.drop_column('revisions', 'search_vector')
    op.drop_column('revisions', 'cover_alt')
    op.drop_column('revisions', 'cover_media_id')
    op.drop_index('ix_posts_featured', table_name='posts', postgresql_where=sa.text('featured'))
    op.drop_column('posts', 'featured')
    op.drop_constraint(op.f('fk_drafts_cover_media_id_media'), 'drafts', type_='foreignkey')
    op.drop_column('drafts', 'cover_alt')
    op.drop_column('drafts', 'cover_media_id')
    op.drop_index(op.f('ix_revision_media_media_id'), table_name='revision_media')
    op.drop_table('revision_media')
    op.drop_index(op.f('ix_draft_media_media_id'), table_name='draft_media')
    op.drop_table('draft_media')
    op.drop_index(op.f('ix_media_created_at'), table_name='media')
    op.drop_index(op.f('ix_media_author_id'), table_name='media')
    op.drop_table('media')
    op.drop_table('rate_limits')
    op.drop_index('ix_cache_refreshes_waiting', table_name='cache_refreshes', postgresql_where=sa.text('completed_at IS NULL'))
    op.drop_table('cache_refreshes')
