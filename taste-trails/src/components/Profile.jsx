import React, { useState, useEffect } from 'react'
import { Lock, Unlock } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import StarRating from './StarRating'
import Saved from './Saved'
import EditRatingModal from './EditRatingModal'
import EditBioModal from './EditBioModal'
import RatingFolders from './RatingFolders'
import PostGrid from './PostGrid'
import { PlacePhoto } from './RestaurantCard'
import { API_BASE_URL } from '../config/api'
import {
  getActiveProfileId,
  getPrivateProfileForUser,
  loadUserScopedValue,
  saveUserScopedValue,
  setPrivateProfileForUser
} from '../utils/accountStorage'

/**
 * Profile Component - User's Own Profile with Privacy Toggle
 * 
 * Instagram-style Private Account Control:
 * - Users can toggle their account between public and private modes
 * - Private toggle is displayed prominently in the profile header
 * - When enabled: other users see "This account is private" and need to request to follow
 * - When disabled: anyone can view the user's posts and ratings
 * - Changes are saved to the backend and synchronized with the profile
 */

export default function Profile({ userPosts = [], onEditPost, onDeletePost, onOpenDish }) {
  const { profile, user, refreshProfile } = useAuth()
  const profileId = profile?.id || getActiveProfileId()
  const [gallery, setGallery] = useState([])
  const [badges, setBadges] = useState([])
  const [activeTab, setActiveTab] = useState('posts')
  const [menuOpen, setMenuOpen] = useState(null)
  const [editingItem, setEditingItem] = useState(null)
  const [editingBio, setEditingBio] = useState(false)
  const [bio, setBio] = useState(() =>
    loadUserScopedValue('user_bio', 'Rate the dishes you order.', profileId)
  )
  const [isPrivate, setIsPrivate] = useState(false)
  const [updatingPrivacy, setUpdatingPrivacy] = useState(false)

  useEffect(() => {
    // Load privacy setting from profile
    if (profile?.is_private !== undefined) {
      const localPrivate = getPrivateProfileForUser(profile.id)
      setIsPrivate(typeof localPrivate === 'boolean' ? localPrivate : profile.is_private)
    }
  }, [profile])

  useEffect(() => {
    setBio(loadUserScopedValue('user_bio', 'Rate the dishes you order.', profileId))
  }, [profileId])

  useEffect(() => {
    const loadBadges = () => {
      try {
        const raw = localStorage.getItem('taste-trails-badges')
        const allBadges = raw ? JSON.parse(raw) : []
        // Filter badges for current user
        const userBadges = allBadges.filter(b => b.user === 'You')
        setBadges(userBadges)
      } catch (e) {
        setBadges([])
      }
    }

    const loadRatedItems = () => {
      try {
        const saved = JSON.parse(localStorage.getItem(`my-rated-items:${profileId}`) || '[]')
        setGallery(saved)
      } catch (e) {
        setGallery([])
      }
    }

    loadBadges()
    loadRatedItems()

    const handlePostsCleared = () => setGallery([])
    const handleRatingSaved = () => loadRatedItems()
    window.addEventListener('postsCleared', handlePostsCleared)
    window.addEventListener('ratingSaved', handleRatingSaved)
    return () => {
      window.removeEventListener('postsCleared', handlePostsCleared)
      window.removeEventListener('ratingSaved', handleRatingSaved)
    }
  }, [profileId])

  const handleEditRating = (item) => {
    setEditingItem(item)
  }

  const handleSaveRating = (updatedItem) => {
    const updatedGallery = gallery.map(g => 
      g.entryId === updatedItem.entryId 
        ? updatedItem
        : g
    )
    setGallery(updatedGallery)
    localStorage.setItem(`my-rated-items:${profileId}`, JSON.stringify(updatedGallery))
    setEditingItem(null)
    setMenuOpen(null)
    window.dispatchEvent(new Event('ratingSaved'))
  }

  const handleDeleteRating = (item) => {
    if (confirm(`Delete rating for ${item.dish}?`)) {
      const updatedGallery = gallery.filter(g => g.entryId !== item.entryId)
      setGallery(updatedGallery)
      localStorage.setItem(`my-rated-items:${profileId}`, JSON.stringify(updatedGallery))
      setMenuOpen(null)
      window.dispatchEvent(new Event('ratingSaved'))
    }
  }

  const handleSaveBio = async (updatedInfo) => {
    try {
      // Save bio locally
      setBio(updatedInfo.bio)
      saveUserScopedValue('user_bio', updatedInfo.bio, profileId)
      
      // Try to update profile name on backend if server is running
      try {
        const response = await fetch(`${API_BASE_URL}/auth/profile`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${localStorage.getItem('access_token')}`
          },
          body: JSON.stringify({
            name: updatedInfo.displayName,
            email: profile?.email,
            is_private: isPrivate // Include current privacy setting
          })
        })
        if (response.ok) {
          await refreshProfile()
        }
      } catch (e) {
        // Backend not available, but bio saved locally
        console.warn('Backend not available, bio saved locally only')
      }
      
      setEditingBio(false)
    } catch (e) {
      console.error('Error saving bio:', e)
      alert(`Error saving bio: ${e.message}`)
    }
  }

  /**
   * Toggle Privacy Setting - Instagram-style
   * When user toggles private mode:
   * - Sends update to backend to save is_private flag
   * - Updates local state immediately for responsive UI
   * - Refreshes profile to sync with backend
   * 
   * Effect on other users:
   * - Private ON: Only followers can see posts/ratings. Others see lock icon and "Request to Follow"
   * - Private OFF: Everyone can view posts/ratings freely
   */
  const handlePrivacyToggle = async () => {
    setUpdatingPrivacy(true)
    const newPrivacyState = !isPrivate
    
    try {
      const response = await fetch(`${API_BASE_URL}/auth/profile`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('access_token')}`
        },
        body: JSON.stringify({
          name: profile?.name,
          email: profile?.email,
          is_private: newPrivacyState
        })
      })

      if (response.ok) {
        setIsPrivate(newPrivacyState)
        setPrivateProfileForUser(profileId, newPrivacyState)
        window.dispatchEvent(new Event('privacyUpdated'))
        await refreshProfile()
        alert(`Account is now ${newPrivacyState ? 'private' : 'public'}`)
      } else {
        alert('Failed to update privacy setting')
      }
    } catch (e) {
      console.error('Error updating privacy:', e)
      setIsPrivate(newPrivacyState)
      setPrivateProfileForUser(profileId, newPrivacyState)
      window.dispatchEvent(new Event('privacyUpdated'))
      alert('Error updating privacy setting')
    } finally {
      setUpdatingPrivacy(false)
    }
  }

  // Get user's first name for display
  const displayName = profile?.name || user?.email?.split('@')[0] || 'Food Explorer'
  const userEmail = profile?.email || user?.email || ''
  const userRole = profile?.role || 'user'

  return (
    <div className="screen space-y-8">
      <div className="flex items-center gap-4">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--brand-soft)] text-2xl font-semibold text-[var(--brand)]">
          {displayName.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-semibold">
            {displayName}
            {userRole === 'admin' && <span className="meta ml-2">Admin</span>}
          </h1>
          <p className="meta truncate">{userEmail}</p>
        </div>
      </div>
      {bio && <p className="meta">{bio}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setEditingBio(true)} className="btn btn-quiet">Edit profile</button>
        <button
          type="button"
          onClick={handlePrivacyToggle}
          disabled={updatingPrivacy}
          className="btn btn-quiet inline-flex items-center gap-2"
          title={isPrivate ? 'Account is private. Only followers can see your posts.' : 'Account is public. Anyone can see your posts.'}
        >
          {isPrivate ? <Lock aria-hidden="true" className="h-4 w-4" /> : <Unlock aria-hidden="true" className="h-4 w-4" />}
          {updatingPrivacy ? 'Updating' : isPrivate ? 'Private' : 'Public'}
        </button>
      </div>

      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`btn ${activeTab === 'posts' ? 'btn-primary' : 'btn-quiet'}`} onClick={() => setActiveTab('posts')}>Posts</button>
          <button type="button" className={`btn ${activeTab === 'folders' ? 'btn-primary' : 'btn-quiet'}`} onClick={() => setActiveTab('folders')}>Folders</button>
          <button type="button" className={`btn ${activeTab === 'saved' ? 'btn-primary' : 'btn-quiet'}`} onClick={() => setActiveTab('saved')}>Saved</button>
          <button type="button" className={`btn ${activeTab === 'my-content' ? 'btn-primary' : 'btn-quiet'}`} onClick={() => setActiveTab('my-content')}>Content</button>
        </div>
        {activeTab === 'folders' && <RatingFolders userId={profile?.id} own onOpenDish={onOpenDish} />}
        {activeTab === 'posts' && <PostGrid userId={profile?.id} />}
        {activeTab === 'saved' && <Saved />}
      </div>

      {/* Badges Section */}
      {badges.length > 0 && (
        <div className="grid grid-cols-2 gap-4">
          {badges.map((badge) => (
            <div key={badge.id} className="py-2">
              <div className="font-semibold">{badge.name}</div>
              <div className="meta">{new Date(badge.earnedAt).toLocaleDateString()}</div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'my-content' && (
        <div className="space-y-3">
          {userPosts && userPosts.length > 0 ? (
            userPosts.map((post) => (
              <div key={post.id} className="relative py-3">
                <div className="flex gap-3 p-3">
                  <PlacePhoto src={post.image} alt={post.dish || ''} className="h-24 w-24 shrink-0 rounded" />
                  <div className="flex-1">
                    <div className="font-semibold">{post.restaurant}</div>
                    <div className="text-sm text-gray-600">{post.dish}</div>
                    <div className="text-sm text-gray-500 mt-1 line-clamp-2">{post.caption}</div>
                  </div>
                  <div className="relative">
                    <button
                      type="button"
                      aria-label="Post actions"
                      aria-expanded={menuOpen === post.id}
                      aria-haspopup="menu"
                      onClick={() => setMenuOpen(menuOpen === post.id ? null : post.id)}
                      className="p-2 hover:bg-gray-100 rounded-full text-gray-600"
                    >
                      <span aria-hidden="true">⋯</span>
                    </button>
                    {menuOpen === post.id && (
                      <div className="absolute right-0 mt-2 w-28 bg-white border rounded-lg shadow-lg z-10">
                        {onEditPost && (
                          <button
                            className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50"
                            onClick={() => { setMenuOpen(null); onEditPost(post) }}
                          >
                            Edit
                          </button>
                        )}
                        {onDeletePost && (
                          <button
                            className="w-full text-left px-3 py-2 text-sm text-red-600 hover:bg-gray-50 border-t"
                            onClick={() => { setMenuOpen(null); onDeletePost(post) }}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))
          ) : null}
          {gallery && gallery.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {gallery.map((g) => (
                <div key={g.entryId} className="relative flex flex-col">
                  <div className="relative flex h-40 items-center justify-center overflow-hidden rounded-2xl bg-[var(--brand-soft)] text-3xl font-semibold text-[var(--brand)]">
                    {g.image ? (
                      <PlacePhoto src={g.image} alt={g.dish || ''} className="h-full w-full" />
                    ) : (
                      g.dish?.charAt(0)?.toUpperCase() || '🍴'
                    )}
                    <div className="absolute top-2 right-2">
                      <button
                        type="button"
                        aria-label="Rating actions"
                        aria-expanded={menuOpen === g.entryId}
                        aria-haspopup="menu"
                        onClick={() => setMenuOpen(menuOpen === g.entryId ? null : g.entryId)}
                        className="p-3 hover:bg-black hover:bg-opacity-30 rounded-full text-white text-2xl"
                      >
                        <span aria-hidden="true">⋯</span>
                      </button>
                      {menuOpen === g.entryId && (
                        <div className="absolute right-0 mt-2 w-28 bg-white border rounded-lg shadow-lg z-10">
                          <button
                            className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50"
                            onClick={() => handleEditRating(g)}
                          >
                            Edit
                          </button>
                          <button
                            className="w-full text-left px-3 py-2 text-sm text-red-600 hover:bg-gray-50 border-t"
                            onClick={() => handleDeleteRating(g)}
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="p-4 space-y-2">
                    <div className="text-sm text-gray-500 truncate">{g.restaurant || 'Restaurant'}</div>
                    <div className="font-semibold text-lg truncate">{g.dish || 'Dish'}</div>
                    <div className="flex items-center gap-2">
                      <StarRating value={g.rating} />
                      <span className="text-sm font-semibold text-gray-700">{Number(g.rating).toFixed(1)}/10</span>
                    </div>
                    {g.comment && (
                      <div className="text-sm text-gray-600 line-clamp-2">{g.comment}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          {(!userPosts || userPosts.length === 0) && (!gallery || gallery.length === 0) && (
            <p className="meta">No notes yet.</p>
          )}
        </div>
      )}

      {editingItem && (
        <EditRatingModal
          item={editingItem}
          onSave={handleSaveRating}
          onCancel={() => setEditingItem(null)}
        />
      )}

      {editingBio && (
        <EditBioModal
          displayName={displayName}
          bio={bio}
          onSave={handleSaveBio}
          onCancel={() => setEditingBio(false)}
        />
      )}
    </div>
  )
}
