import { useEffect, useState } from 'react'
import { API_BASE_URL } from '../config/api'
import { PlacePhoto } from './RestaurantCard'

export default function PostGrid({ userId }) {
  const [posts, setPosts] = useState([])
  useEffect(() => {
    if (!userId) return
    const token = localStorage.getItem('access_token')
    fetch(`${API_BASE_URL}/api/users/${encodeURIComponent(userId)}/posts`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    }).then((res) => res.ok ? res.json() : { posts: [] }).then((data) => setPosts(data.posts || [])).catch(() => setPosts([]))
  }, [userId])
  if (!posts.length) return <p className="text-sm text-[var(--mute)]">No posts yet.</p>
  return (
    <div className="grid grid-cols-3 gap-1">
      {posts.map((post) => (
        <div key={post.id} className="aspect-square overflow-hidden bg-[var(--surface)]">
          <PlacePhoto
            src={post.thumb || post.photo ? ((post.thumb || post.photo).startsWith('/') ? `${API_BASE_URL}${post.thumb || post.photo}` : (post.thumb || post.photo)) : null}
            className="h-full w-full"
          />
        </div>
      ))}
    </div>
  )
}
