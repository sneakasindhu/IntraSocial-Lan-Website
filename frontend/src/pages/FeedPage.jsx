import { useEffect, useState } from 'react';
import { ArrowLeft, Heart, MessageCircle, Send, Trash2, UsersRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api, getErrorMessage } from '../services/api';

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

export default function FeedPage() {
  const { user } = useAuth();
  const [posts, setPosts] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [draft, setDraft] = useState('');
  const [comments, setComments] = useState({});
  const [commentDrafts, setCommentDrafts] = useState({});
  const [expandedPostId, setExpandedPostId] = useState(null);
  const [replyTarget, setReplyTarget] = useState(null);
  const [editingPostId, setEditingPostId] = useState(null);
  const [editDraft, setEditDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api.get('/posts')
      .then(({ data }) => {
        if (!active) return;
        setPosts(data.posts);
        setNextCursor(data.nextCursor);
      })
      .catch((requestError) => { if (active) setError(getErrorMessage(requestError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refreshKey]);

  function updatePost(post) {
    setPosts((current) => current.map((item) => item.id === post.id ? post : item));
  }

  async function publish(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { data } = await api.post('/posts', { body: draft });
      setPosts((current) => [data.post, ...current]);
      setDraft('');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function toggleLike(post) {
    setError('');
    setBusy(true);
    try {
      const action = post.likedByMe ? api.delete(`/posts/${post.id}/likes`) : api.post(`/posts/${post.id}/likes`);
      const { data } = await action;
      updatePost(data.post);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function toggleComments(postId) {
    if (expandedPostId === postId) {
      setExpandedPostId(null);
      setReplyTarget(null);
      return;
    }
    setExpandedPostId(postId);
    setReplyTarget(null);
    if (comments[postId]) return;
    setError('');
    try {
      const { data } = await api.get(`/posts/${postId}/comments`);
      setComments((current) => ({ ...current, [postId]: data.comments }));
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  async function addComment(event, postId) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const isReply = replyTarget?.postId === postId;
      const { data } = await api.post(`/posts/${postId}/comments`, {
        body: commentDrafts[postId],
        ...(isReply ? { parentId: replyTarget.id } : {}),
      });
      setComments((current) => ({ ...current, [postId]: [...(current[postId] || []), data.comment] }));
      setCommentDrafts((current) => ({ ...current, [postId]: '' }));
      setReplyTarget(null);
      updatePost(data.post);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(postId) {
    setError('');
    setBusy(true);
    try {
      const { data } = await api.put(`/posts/${postId}`, { body: editDraft });
      updatePost(data.post);
      setEditingPostId(null);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function deletePost(postId) {
    if (!window.confirm('Delete this post and its comments?')) return;
    setError('');
    setBusy(true);
    try {
      await api.delete(`/posts/${postId}`);
      setPosts((current) => current.filter((post) => post.id !== postId));
      setComments((current) => {
        const next = { ...current };
        delete next[postId];
        return next;
      });
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function loadMore() {
    if (!nextCursor) return;
    setLoadingMore(true);
    setError('');
    try {
      const { data } = await api.get('/posts', { params: { cursor: nextCursor } });
      setPosts((current) => [...current, ...data.posts]);
      setNextCursor(data.nextCursor);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <main className="dashboard-layout">
      <aside className="dashboard-sidebar">
        <Link className="brand-lockup dashboard-brand" to={`/app/${user?.role}`}>
          <span className="brand-mark"><UsersRound size={19} /></span>
          <span>intra<span>social</span></span>
        </Link>
        <p className="dashboard-nav-label">WORKSPACE</p>
        <nav className="dashboard-nav" aria-label="Workspace navigation">
          <Link className="dashboard-nav-link" to={`/app/${user?.role}`}><ArrowLeft size={17} /> Dashboard</Link>
          <Link className="dashboard-nav-link" to={`/app/${user?.role}/people`}>People</Link>
          <Link className="dashboard-nav-link active" to={`/app/${user?.role}/feed`} aria-current="page">Social feed</Link>
        </nav>
        <div className="dashboard-sidebar-bottom">
          <span className="dashboard-user-name">{user?.fullName || user?.email}</span>
          <span className="dashboard-user-role">{user?.role?.toUpperCase()} ACCOUNT</span>
        </div>
      </aside>
      <section className="dashboard-main">
        <header className="dashboard-topbar">
          <div className="dashboard-topbar-label"><UsersRound size={16} /> Company network</div>
          <span className="dashboard-role-badge">{user?.role?.toUpperCase()}</span>
        </header>
        <div className="dashboard-content feed-content">
          <div className="dashboard-heading">
            <div>
              <p className="dashboard-eyebrow">INTERNAL SOCIAL</p>
              <h1>Social feed</h1>
              <p>Updates shared by active employees across your organization.</p>
            </div>
          </div>

          {error && <div className="message message-error dashboard-error" role="alert">{error}</div>}

          <form className="feed-composer" onSubmit={publish}>
            <label htmlFor="post-body">Share an update</label>
            <textarea id="post-body" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={5000} required placeholder="What would you like to share with your colleagues?" />
            <div className="feed-composer-footer">
              <span>{draft.length}/5000</span>
              <button type="submit" className="feed-primary-button" disabled={busy || !draft.trim()}>
                <Send size={15} /> {busy ? 'Publishing…' : 'Publish'}
              </button>
            </div>
          </form>

          {loading ? <div className="dashboard-state" role="status">Loading posts from MySQL…</div>
            : posts.length === 0 ? <section className="dashboard-panel feed-empty"><h2>No posts yet</h2><p>When employees publish updates, they will appear here.</p></section>
              : <div className="feed-list">
                {posts.map((post) => {
                  const isOwner = String(post.authorId) === String(user?.id);
                  const postComments = comments[post.id] || [];
                  return <article className="feed-post" key={post.id}>
                    <header className="feed-post-header">
                      <div className="people-avatar" aria-hidden="true">{post.authorName.slice(0, 1).toUpperCase()}</div>
                      <div className="feed-author">
                        <strong>{post.authorName}</strong>
                        <time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time>
                      </div>
                      {isOwner && <div className="feed-owner-actions">
                        {editingPostId === post.id
                          ? <button type="button" onClick={() => saveEdit(post.id)} disabled={busy}>Save</button>
                          : <button type="button" onClick={() => { setEditingPostId(post.id); setEditDraft(post.body); }}>Edit</button>}
                        <button type="button" aria-label="Delete post" onClick={() => deletePost(post.id)} disabled={busy}><Trash2 size={15} /></button>
                      </div>}
                    </header>
                    {editingPostId === post.id
                      ? <textarea className="feed-edit-input" value={editDraft} maxLength={5000} onChange={(event) => setEditDraft(event.target.value)} aria-label="Edit post text" />
                      : <p className="feed-post-body">{post.body}</p>}
                    <div className="feed-post-actions">
                      <button type="button" className={post.likedByMe ? 'feed-action liked' : 'feed-action'} onClick={() => toggleLike(post)} disabled={busy}>
                        <Heart size={16} fill={post.likedByMe ? 'currentColor' : 'none'} /> {post.likeCount} {post.likeCount === 1 ? 'like' : 'likes'}
                      </button>
                      <button type="button" className="feed-action" onClick={() => toggleComments(post.id)}>
                        <MessageCircle size={16} /> {post.commentCount} {post.commentCount === 1 ? 'comment' : 'comments'}
                      </button>
                    </div>
                    {expandedPostId === post.id && <section className="feed-comments" aria-label="Post comments">
                      {postComments.map((comment) => <div className={comment.parentId ? 'feed-comment feed-comment-reply' : 'feed-comment'} key={comment.id}>
                        <strong>{comment.authorName}</strong>
                        <p>{comment.body}</p>
                        <button type="button" onClick={() => setReplyTarget({ id: comment.id, postId: post.id, authorName: comment.authorName })}>Reply</button>
                      </div>)}
                      <form className="feed-comment-form" onSubmit={(event) => addComment(event, post.id)}>
                        {replyTarget?.postId === post.id && <div className="feed-replying">Replying to {replyTarget.authorName}<button type="button" onClick={() => setReplyTarget(null)}>Cancel</button></div>}
                        <input
                          value={commentDrafts[post.id] || ''}
                          onChange={(event) => setCommentDrafts((current) => ({ ...current, [post.id]: event.target.value }))}
                          maxLength={2000}
                          required
                          aria-label="Write a comment"
                          placeholder={replyTarget?.postId === post.id ? 'Write a reply…' : 'Write a comment…'}
                        />
                        <button type="submit" disabled={busy || !commentDrafts[post.id]?.trim()}>Send</button>
                      </form>
                    </section>}
                  </article>;
                })}
                {nextCursor && <button type="button" className="feed-load-more" onClick={loadMore} disabled={loadingMore}>{loadingMore ? 'Loading…' : 'Load older posts'}</button>}
              </div>}
        </div>
      </section>
    </main>
  );
}
