import { useEffect, useState } from 'react'
import { API_BASE_URL } from '../config/api'

const TOKEN_KEY = 'tastetrails-admin-token'

function authHeaders() {
  return { Authorization: `Bearer ${sessionStorage.getItem(TOKEN_KEY) || ''}`, 'Content-Type': 'application/json' }
}

export default function AdminApp() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || '')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [overview, setOverview] = useState(null)
  const [restaurants, setRestaurants] = useState([])
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [selected, setSelected] = useState(null)
  const [items, setItems] = useState([])
  const [draft, setDraft] = useState({ name: '', price: '', category: '' })
  const [sponsored, setSponsored] = useState({ enabled: true, label: '', detail: '' })
  const [reports, setReports] = useState([])

  useEffect(() => {
    fetch(`${API_BASE_URL}/api/admin/status`).then((res) => res.json()).then((data) => {
      if (!data.configured) setNote(data.note || 'Admin login is not configured.')
    }).catch(() => setNote('Admin server is unavailable.'))
  }, [])

  async function loadDashboard() {
    const headers = authHeaders()
    const [stats, places, slot, flags] = await Promise.all([
      fetch(`${API_BASE_URL}/api/admin/overview`, { headers }).then((res) => res.json()),
      fetch(`${API_BASE_URL}/api/admin/restaurants?${new URLSearchParams({ q: query, filter })}`, { headers }).then((res) => res.json()),
      fetch(`${API_BASE_URL}/api/admin/sponsored`, { headers }).then((res) => res.json()),
      fetch(`${API_BASE_URL}/api/admin/reports`, { headers }).then((res) => res.json())
    ])
    setOverview(stats)
    setRestaurants(places.restaurants || [])
    setSponsored(slot)
    setReports(flags.reports || [])
  }

  useEffect(() => {
    if (token) loadDashboard().catch(() => setError('Could not load the admin dashboard.'))
  }, [token, filter])

  async function login(event) {
    event.preventDefault()
    setError('')
    const res = await fetch(`${API_BASE_URL}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    })
    const data = await res.json().catch(() => ({}))
    setPassword('')
    if (!res.ok) {
      setError(data.error || 'Admin sign-in failed')
      return
    }
    sessionStorage.setItem(TOKEN_KEY, data.token)
    setToken(data.token)
  }

  async function openRestaurant(row) {
    setSelected(row)
    const res = await fetch(`${API_BASE_URL}/api/admin/restaurants/${row.id}/menu`, { headers: authHeaders() })
    const data = await res.json()
    setItems(data.items || [])
  }

  async function verify(row, verified) {
    await fetch(`${API_BASE_URL}/api/admin/restaurants/${row.id}/verify`, {
      method: 'POST', headers: authHeaders(), body: JSON.stringify({ verified })
    })
    await loadDashboard()
  }

  async function hide(row, hidden) {
    await fetch(`${API_BASE_URL}/api/admin/restaurants/${row.id}/hide`, {
      method: 'POST', headers: authHeaders(), body: JSON.stringify({ hidden })
    })
    await loadDashboard()
  }

  async function saveItem(item) {
    await fetch(`${API_BASE_URL}/api/admin/items/${item.id}`, {
      method: 'PATCH', headers: authHeaders(), body: JSON.stringify({ name: item.name, price: item.price, category: item.category })
    })
    if (selected) await openRestaurant(selected)
  }

  async function deleteItem(item) {
    await fetch(`${API_BASE_URL}/api/admin/items/${item.id}`, { method: 'DELETE', headers: authHeaders() })
    if (selected) await openRestaurant(selected)
  }

  async function addItem(event) {
    event.preventDefault()
    if (!selected || !draft.name.trim()) return
    await fetch(`${API_BASE_URL}/api/admin/restaurants/${selected.id}/items`, {
      method: 'POST', headers: authHeaders(), body: JSON.stringify(draft)
    })
    setDraft({ name: '', price: '', category: '' })
    await openRestaurant(selected)
  }

  async function saveSponsored(event) {
    event.preventDefault()
    const res = await fetch(`${API_BASE_URL}/api/admin/sponsored`, {
      method: 'PUT', headers: authHeaders(), body: JSON.stringify(sponsored)
    })
    setSponsored(await res.json())
  }

  if (!token) {
    return (
      <main className="mx-auto max-w-md px-5 py-16">
        <h1 className="text-3xl font-semibold">Admin</h1>
        {note && <p className="mt-3 text-sm text-stone-600">{note}</p>}
        <form className="mt-6 space-y-3" onSubmit={login}>
          <input className="w-full rounded-xl border px-3 py-3" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Admin email or username" autoComplete="username" />
          <input className="w-full rounded-xl border px-3 py-3" type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Password" autoComplete="current-password" />
          {error && <p className="text-sm text-red-700">{error}</p>}
          <button className="rounded-xl bg-stone-900 px-4 py-3 text-white" type="submit">Sign in</button>
        </form>
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-5xl space-y-8 px-5 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-semibold">Admin</h1>
        <button type="button" className="text-sm" onClick={() => { sessionStorage.removeItem(TOKEN_KEY); setToken('') }}>Sign out</button>
      </div>
      {overview && (
        <section className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {[
            ['Restaurants', overview.restaurants],
            ['Verified menus', overview.verified],
            ['Dishes', overview.dishes],
            ['Users', overview.users],
            ['Ratings', overview.ratings],
            ['Posts', overview.posts]
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-white p-4 shadow-sm">
              <p className="text-sm text-stone-500">{label}</p>
              <p className="text-2xl font-semibold">{value ?? 0}</p>
            </div>
          ))}
        </section>
      )}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Restaurants</h2>
        <div className="flex flex-wrap gap-2">
          <input className="rounded-xl border px-3 py-2" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search restaurants" />
          <button type="button" className="rounded-xl border px-3 py-2" onClick={() => loadDashboard()}>Search</button>
          {[['all', 'All'], ['verified', 'Verified'], ['unverified', 'Unverified']].map(([id, label]) => (
            <button key={id} type="button" className={`rounded-xl px-3 py-2 ${filter === id ? 'bg-stone-900 text-white' : 'border'}`} onClick={() => setFilter(id)}>{label}</button>
          ))}
        </div>
        <div className="space-y-2">
          {restaurants.slice(0, 40).map((row) => (
            <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white p-3 shadow-sm">
              <button type="button" className="text-left font-medium" onClick={() => openRestaurant(row)}>{row.name}</button>
              <span className="flex gap-3 text-sm">
                <button type="button" className="underline" onClick={() => verify(row, !row.menu_verified)}>{row.menu_verified ? 'Verified' : 'Verify menu'}</button>
                <button type="button" className="underline" onClick={() => hide(row, !row.hidden)}>{row.hidden ? 'Unhide' : 'Hide'}</button>
              </span>
            </div>
          ))}
        </div>
      </section>
      {selected && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">{selected.name} menu</h2>
          {items.map((item) => (
            <div key={item.id} className="flex flex-wrap gap-2">
              <input className="rounded-xl border px-3 py-2" value={item.name} onChange={(event) => setItems((current) => current.map((row) => row.id === item.id ? { ...row, name: event.target.value } : row))} />
              <input className="w-24 rounded-xl border px-3 py-2" value={item.price ?? ''} onChange={(event) => setItems((current) => current.map((row) => row.id === item.id ? { ...row, price: event.target.value } : row))} />
              <button type="button" onClick={() => saveItem(item)}>Save</button>
              <button type="button" onClick={() => deleteItem(item)}>Delete</button>
            </div>
          ))}
          <form className="flex flex-wrap gap-2" onSubmit={addItem}>
            <input className="rounded-xl border px-3 py-2" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Dish name" />
            <input className="w-24 rounded-xl border px-3 py-2" value={draft.price} onChange={(event) => setDraft({ ...draft, price: event.target.value })} placeholder="Price" />
            <button className="rounded-xl bg-stone-900 px-3 py-2 text-white" type="submit">Add dish</button>
          </form>
        </section>
      )}
      <section>
        <h2 className="text-xl font-semibold">Sponsored slot</h2>
        <form className="mt-3 space-y-2" onSubmit={saveSponsored}>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sponsored.enabled !== false} onChange={(event) => setSponsored({ ...sponsored, enabled: event.target.checked })} /> Show on Discover</label>
          <input className="w-full rounded-xl border px-3 py-2" value={sponsored.label || ''} onChange={(event) => setSponsored({ ...sponsored, label: event.target.value })} />
          <input className="w-full rounded-xl border px-3 py-2" value={sponsored.detail || ''} onChange={(event) => setSponsored({ ...sponsored, detail: event.target.value })} />
          <button className="rounded-xl bg-stone-900 px-3 py-2 text-white" type="submit">Save sponsored slot</button>
        </form>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Reports</h2>
        {reports.length === 0 && <p className="text-sm text-stone-500">No reports.</p>}
        {reports.map((report) => (
          <div key={report.id} className="flex items-center justify-between rounded-2xl bg-white p-3 shadow-sm">
            <p className="text-sm">{report.reason}</p>
            <button type="button" onClick={() => fetch(`${API_BASE_URL}/api/admin/reports/${report.id}?remove=1`, { method: 'DELETE', headers: authHeaders() }).then(() => loadDashboard())}>Remove</button>
          </div>
        ))}
      </section>
    </main>
  )
}
