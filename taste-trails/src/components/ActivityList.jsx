import { useEffect, useState } from 'react'
import { API_BASE_URL } from '../config/api'

export default function ActivityList() {
  const [items, setItems] = useState([])
  const [requests, setRequests] = useState([])

  useEffect(() => {
    const headers = { Authorization: `Bearer ${localStorage.getItem('access_token') || ''}` }
    fetch(`${API_BASE_URL}/api/activity`, { headers }).then((res) => res.ok ? res.json() : { notifications: [] }).then((data) => setItems(data.notifications || [])).catch(() => {})
    fetch(`${API_BASE_URL}/api/follow-requests/incoming`, { headers }).then((res) => res.ok ? res.json() : { requests: [] }).then((data) => setRequests(data.requests || [])).catch(() => {})
  }, [])

  async function respond(id, action) {
    await fetch(`${API_BASE_URL}/api/follow-requests/${id}/${action}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${localStorage.getItem('access_token') || ''}` }
    })
    setRequests((current) => current.filter((item) => item.id !== id))
  }

  return (
    <div className="max-h-[70vh] space-y-3 overflow-y-auto px-4 pb-6">
      {requests.map((request) => (
        <div key={request.id} className="flex items-center justify-between gap-2 text-sm">
          <span>{request.requester?.name || 'Someone'} requested to follow</span>
          <span className="flex gap-2">
            <button type="button" className="btn btn-primary" onClick={() => respond(request.id, 'accept')}>Accept</button>
            <button type="button" className="btn btn-quiet" onClick={() => respond(request.id, 'decline')}>Decline</button>
          </span>
        </div>
      ))}
      {items.map((item) => (
        <p key={item.id} className="text-sm"><span className="font-semibold">{item.actor?.username || item.actor?.name}</span> {item.text}</p>
      ))}
      {!items.length && !requests.length && <p className="text-sm text-[var(--mute)]">No activity yet.</p>}
    </div>
  )
}
