"""Create authors, posts and revisions

Revision ID: 2b350de60860
Revises: 
Create Date: 2026-12-23 16:10:23.937168

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '2b350de60860'
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table('authors',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('github_id', sa.BigInteger(), nullable=False),
    sa.Column('display_name', sa.Text(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_authors')),
    sa.UniqueConstraint('github_id', name=op.f('uq_authors_github_id'))
    )
    op.create_table('posts',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('author_id', sa.Uuid(), nullable=False),
    sa.Column('slug', sa.Text(), nullable=False),
    sa.Column('live_revision_id', sa.Uuid(), nullable=True),
    sa.Column('first_published_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('archived_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'", name=op.f('ck_posts_slug_format')),
    sa.CheckConstraint('live_revision_id IS NULL OR archived_at IS NULL', name=op.f('ck_posts_archived_is_not_live')),
    sa.CheckConstraint('live_revision_id IS NULL OR first_published_at IS NOT NULL', name=op.f('ck_posts_live_has_publication_date')),
    sa.ForeignKeyConstraint(['author_id'], ['authors.id'], name=op.f('fk_posts_author_id_authors')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_posts')),
    sa.UniqueConstraint('slug', name=op.f('uq_posts_slug'))
    )
    op.create_index(op.f('ix_posts_author_id'), 'posts', ['author_id'], unique=False)
    op.create_index('ix_posts_live_by_date', 'posts', ['first_published_at', 'id'], unique=False, postgresql_where=sa.text('live_revision_id IS NOT NULL'))
    op.create_table('revisions',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('post_id', sa.Uuid(), nullable=False),
    sa.Column('number', sa.Integer(), nullable=False),
    sa.Column('title', sa.Text(), nullable=False),
    sa.Column('description', sa.Text(), nullable=False),
    sa.Column('body_markdown', sa.Text(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('number > 0', name=op.f('ck_revisions_number_positive')),
    sa.ForeignKeyConstraint(['post_id'], ['posts.id'], name=op.f('fk_revisions_post_id_posts')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_revisions')),
    sa.UniqueConstraint('id', 'post_id', name=op.f('uq_revisions_id_post_id')),
    sa.UniqueConstraint('post_id', 'number', name=op.f('uq_revisions_post_id_number'))
    )

    # posts and revisions reference each other, so this waits until both tables exist.
    op.create_foreign_key(
        'fk_posts_live_revision', 'posts', 'revisions',
        ['live_revision_id', 'id'], ['id', 'post_id'],
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint('fk_posts_live_revision', 'posts', type_='foreignkey')

    op.drop_table('revisions')
    op.drop_index('ix_posts_live_by_date', table_name='posts', postgresql_where=sa.text('live_revision_id IS NOT NULL'))
    op.drop_index(op.f('ix_posts_author_id'), table_name='posts')
    op.drop_table('posts')
    op.drop_table('authors')
