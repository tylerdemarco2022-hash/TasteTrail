import React, { createContext, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from './context/AuthContext'
import Header from './components/Header'
import BottomTabs from './components/BottomTabs'
import Explore from './components/Explore'
import Discover from './components/Discover'
import { Composer } from './components/PhotoFeed'
import ActivityList from './components/ActivityList'
import Activity from './components/Activity'
import CommunityFeed from './components/CommunityFeed'
import Groups from './components/Groups'
import Profile from './components/Profile'
import RestaurantPage from './components/RestaurantPage'
import Login from './components/Login'
import Signup from './components/Signup'
import Notifications from './components/Notifications'
import Settings from './components/Settings'
import RateScreen from './components/RateScreen'
import Onboarding from './components/Onboarding'
import UserProfile from './components/UserProfile'
import { posts as seedPosts, users as seedUsers, restaurants as seedRestaurants } from './data'
import { HashRouter as Router, Routes, Route, Navigate, useParams, useLocation, useNavigate } from 'react-router-dom';
import { API_BASE_URL } from './config/api'
import ErrorBoundary from './components/ErrorBoundary';
import {
  applyThemeToDocument,
  getActiveProfileId,
  loadUserScopedValue
} from './utils/accountStorage'

const COMMUNITY_POSTS_KEY = 'community-posts'
const CURRENT_USER = 'You'

function isDemoPath() {
  try {
    const hash = String(window.location.hash || '').replace(/^#/, '')
    return hash === '/demo' || hash.startsWith('/demo?')
  } catch {
    return false
  }
}

export const LocationContext = createContext({ location: null, setLocation: () => {} })

function loadCommunityPosts() {
  try {
    const raw = localStorage.getItem(COMMUNITY_POSTS_KEY)
    if (!raw) return seedPosts
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : seedPosts
  } catch (e) {
    return seedPosts
  }
}

function App() {
  const { isAuthenticated, loading, login, loginDemo, signup, profile } = useAuth()
  const activeProfileId = profile?.id || getActiveProfileId()
  const [authView, setAuthView] = useState('login')
  const [showIntro, setShowIntro] = useState(() => {
    try { return localStorage.getItem('tastetrails-intro-seen') !== '1' } catch { return false }
  })
  const [activeTab, setActiveTab] = useState('discover')
  const [activityUnread, setActivityUnread] = useState(false)
  const [demoError, setDemoError] = useState('')
  const [demoPending, setDemoPending] = useState(() => isDemoPath())
  const [menuPost, setMenuPost] = useState(null)
  const [showNotifications, setShowNotifications] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showSearch, setShowSearch] = useState(false)
  const [communityPosts, setCommunityPosts] = useState(() => loadCommunityPosts())
  // Default to Charlotte coordinates to avoid using the user's device location
  const [location, setLocation] = useState({ latitude: 35.2271, longitude: -80.8431 })

  useEffect(() => {
    // Only attempt to read the device geolocation if no location is already set
    if (location) return
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude
        })
      },
      () => {},
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }, [location])

  useEffect(() => {
    localStorage.setItem(COMMUNITY_POSTS_KEY, JSON.stringify(communityPosts))
  }, [communityPosts])

  useEffect(() => {
    const refreshPosts = () => setCommunityPosts(loadCommunityPosts())
    window.addEventListener('postsUpdated', refreshPosts)
    window.addEventListener('postsCleared', refreshPosts)
    return () => {
      window.removeEventListener('postsUpdated', refreshPosts)
      window.removeEventListener('postsCleared', refreshPosts)
    }
  }, [])

  useEffect(() => {
    const applyCurrentTheme = () => {
      const pref = loadUserScopedValue('taste-trails-theme', 'light', activeProfileId)
      applyThemeToDocument(pref)
    }
    applyCurrentTheme()
    window.addEventListener('themeChanged', applyCurrentTheme)
    return () => window.removeEventListener('themeChanged', applyCurrentTheme)
  }, [activeProfileId])

  useEffect(() => {
    if (!isAuthenticated) {
      setActivityUnread(false)
      return undefined
    }
    let cancelled = false
    const load = () => {
      const token = localStorage.getItem('access_token')
      fetch(`${API_BASE_URL}/api/activity`, { headers: { Authorization: `Bearer ${token || ''}` } })
        .then((res) => res.ok ? res.json() : { unread: 0 })
        .then((data) => { if (!cancelled) setActivityUnread(Number(data.unread) > 0) })
        .catch(() => {})
    }
    load()
    const clear = () => setActivityUnread(false)
    window.addEventListener('activityViewed', clear)
    return () => {
      cancelled = true
      window.removeEventListener('activityViewed', clear)
    }
  }, [isAuthenticated])

  const myPosts = useMemo(
    () => communityPosts.filter((p) => p?.userId === activeProfileId || p?.user_id === activeProfileId),
    [communityPosts, activeProfileId]
  )

  const handleAddComment = (postId, text) => {
    setCommunityPosts((prev) => {
      const next = prev.map((post) => {
        if (post.id !== postId) return post
        const comment = {
          id: Date.now(),
          author: CURRENT_USER,
          userName: CURRENT_USER,
          userAvatar: 'https://i.pravatar.cc/64?img=1',
          text,
          timestamp: new Date().toISOString(),
          postAuthor: post?.user?.name || 'Unknown',
          read: false
        }
        const comments = [...(post.comments || []), comment]
        return {
          ...post,
          comments,
          commentCount: (post.commentCount || comments.length)
        }
      })

      try {
        const stored = JSON.parse(localStorage.getItem('taste-trails-comments') || '[]')
        const post = prev.find((p) => p.id === postId)
        if (post) {
          stored.push({
            id: Date.now(),
            author: CURRENT_USER,
            text,
            timestamp: new Date().toISOString(),
            postAuthor: post?.user?.name || 'Unknown',
            read: false
          })
          localStorage.setItem('taste-trails-comments', JSON.stringify(stored))
        }
      } catch (e) {}

      return next
    })
  }

  const handleEditPost = (postToEdit) => {
    setCommunityPosts((prev) => prev.map((p) => (p.id === postToEdit.id ? postToEdit : p)))
  }

  const handleDeletePost = (postToDelete) => {
    setCommunityPosts((prev) => prev.filter((p) => p.id !== postToDelete.id))
  }

  useEffect(() => {
    if (loading) return
    if (!isDemoPath()) {
      setDemoPending(false)
      return
    }
    try { localStorage.setItem('tastetrails-intro-seen', '1') } catch { /* ignore */ }
    setShowIntro(false)
    if (isAuthenticated) {
      window.location.hash = '/'
      setDemoPending(false)
      return
    }
    let cancelled = false
    setDemoPending(true)
    loginDemo().then((result) => {
      if (cancelled) return
      if (!result?.success) {
        setDemoError(result?.error || 'Demo sign-in failed')
        setDemoPending(false)
        return
      }
      window.location.hash = '/'
      setDemoPending(false)
    })
    return () => { cancelled = true }
  }, [loading, isAuthenticated, loginDemo])

  if (loading || demoPending) {
    return (
      <div className="screen pt-16">
        <div className="skeleton mb-4 h-8 w-40" />
        <div className="skeleton mb-3 h-24 w-full" />
        <div className="skeleton h-40 w-full" />
      </div>
    )
  }

  if (!isAuthenticated) {
    if (demoError && isDemoPath()) {
      return (
        <div className="screen pt-16">
          <p className="text-sm text-red-700">{demoError}</p>
        </div>
      )
    }
    if (showIntro) {
      return <Onboarding onDone={(view) => { setShowIntro(false); setAuthView(view === 'signup' ? 'signup' : 'login') }} />
    }
    return authView === 'signup' ? (
      <Signup onSignup={signup} onSwitchToLogin={() => setAuthView('login')} />
    ) : (
      <Login onLogin={login} onSwitchToSignup={() => setAuthView('signup')} />
    )
  }

  const handleOpenProfile = (user) => {
    if (!user?.id) return
    try {
      localStorage.setItem('selectedUserProfile', JSON.stringify(user))
    } catch (e) {}
    setShowSearch(false)
    window.location.hash = `/profile/${user.id}`
  }

  const UserProfileRoute = () => {
    const { userId } = useParams()
    let selectedUser = null
    try {
      const raw = localStorage.getItem('selectedUserProfile')
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed?.id === userId) selectedUser = parsed
      }
    } catch (e) {}

    if (!selectedUser) {
      selectedUser = seedUsers.find((u) => u.id === userId) || {
        id: userId,
        name: 'User',
        email: ''
      }
    }

    return <UserProfile user={selectedUser} onBack={() => window.history.back()} onOpenDish={(post) => {
      setMenuPost({ ...post, restaurant: post.restaurant || post.name, dish: post.dish || '' })
      window.location.hash = '/menu'
    }} />
  }

  const AppShell = () => {
    const location = useLocation()
    const navigate = useNavigate()

    useEffect(() => {
      if (location.pathname !== '/menu' || menuPost) return
      const defaultRestaurant = seedRestaurants.find(
        (restaurant) => (restaurant.name || '').toLowerCase() === 'culinary dropout'
      )
      if (!defaultRestaurant) return
      setMenuPost({
        ...defaultRestaurant,
        name: defaultRestaurant.name || 'Culinary Dropout'
      })
    }, [location.pathname, menuPost])

    const [composing, setComposing] = useState(false)
    const lastListPath = useRef('/')
    const tabFromPath = (path) => {
      if (path.startsWith('/profile')) return 'profile'
      if (path.startsWith('/activity')) return 'activity'
      if (path.startsWith('/explore')) return 'explore'
      return 'discover'
    }

    const pathFromTab = (tab) => {
      if (tab === 'profile') return '/profile'
      if (tab === 'activity') return '/activity'
      if (tab === 'explore') return '/explore'
      return '/'
    }

    useEffect(() => {
      setActiveTab(tabFromPath(location.pathname))
    }, [location.pathname])

    const openMenu = (post) => {
      console.log('openMenu called with post:', post);
      if (!post) return;
      const isUuidLike = (value) =>
        typeof value === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
      const isCatalogId = (value) => /^(?:catalog-)?\d+$/i.test(String(value || ''));
      const inferredRestaurantId = [post.restaurant_id, post.restaurantId, post.id].find((value) => isCatalogId(value) || isUuidLike(value)) || null;
      setMenuPost({
        ...post,
        restaurant: post.restaurant || post.name,
        restaurant_id: inferredRestaurantId
      });
      navigate('/menu');
    }

    const closeMenu = () => {
      setMenuPost(null)
      navigate(lastListPath.current || '/')
    }

    const detail = location.pathname.startsWith('/menu')

    return (
      <LocationContext.Provider value={{ location, setLocation }}>
        <div className="app-shell">
          {!detail && (
            <Header
              title="TasteTrails"
              onNotificationsClick={() => setShowNotifications(true)}
              onSearchClick={() => navigate('/')}
              onSettingsClick={() => setShowSettings(true)}
            />
          )}

          <main className="flex-1">
            <Routes>
              <Route path="/" element={<Discover onOpen={openMenu} />} />
              <Route path="/discover" element={<Discover onOpen={openMenu} />} />
              <Route path="/explore" element={<Explore onOpen={openMenu} onOpenProfile={handleOpenProfile} />} />
              <Route path="/activity" element={<Activity onOpenProfile={handleOpenProfile} />} />
              <Route path="/search" element={<Discover onOpen={openMenu} />} />
              <Route path="/demo" element={<Navigate to="/" replace />} />
              <Route path="/rate" element={<RateScreen />} />
              <Route path="/community" element={<CommunityFeed posts={communityPosts} onAddComment={handleAddComment} onRestaurantClick={openMenu} />} />
              <Route path="/groups" element={<Groups />} />
              <Route path="/profile" element={<Profile userPosts={myPosts} onEditPost={handleEditPost} onDeletePost={handleDeletePost} onOpenDish={openMenu} />} />
              <Route path="/profile/:userId" element={<UserProfileRoute />} />
              <Route path="/menu" element={<RestaurantPage post={menuPost} onBack={closeMenu} />} />
            </Routes>
          </main>

          <BottomTabs
            active={detail ? '' : activeTab}
            unread={activityUnread && activeTab !== 'activity'}
            onTabClick={(tab) => {
              if (tab === 'post') {
                setShowSettings(false)
                setComposing(true)
                return
              }
              setShowSettings(false)
              setActiveTab(tab)
              setMenuPost(null)
              lastListPath.current = pathFromTab(tab)
              navigate(pathFromTab(tab))
            }}
          />

          {showNotifications && (
            <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-sm">
              <div className="absolute inset-x-0 top-0 max-w-3xl mx-auto bg-white rounded-b-3xl shadow-2xl">
                <div className="flex justify-end p-4">
                  <button
                    className="px-3 py-1.5 rounded-lg text-sm font-semibold text-gray-600 hover:bg-gray-100"
                    onClick={() => setShowNotifications(false)}
                  >
                    Close
                  </button>
                </div>
                <ActivityList />
              </div>
            </div>
          )}

          {composing && <Composer onClose={() => setComposing(false)} onPosted={() => { setComposing(false); navigate('/') }} />}

          {showSettings && (
            <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-sm">
              <div className="absolute inset-0 overflow-y-auto pb-[calc(5rem+env(safe-area-inset-bottom))]">
                <Settings onClose={() => setShowSettings(false)} />
              </div>
            </div>
          )}

        </div>
      </LocationContext.Provider>
    )
  }

  return (
    <ErrorBoundary>
      <Router>
        <AppShell />
      </Router>
    </ErrorBoundary>
  )
}

export default App
