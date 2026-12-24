export function rankDishPhotos(photos) {
  return [...(Array.isArray(photos) ? photos : [])]
    .filter((photo) => photo?.photo)
    .sort((a, b) => {
      const likes = (Number(b.likeCount) || 0) - (Number(a.likeCount) || 0)
      if (likes) return likes
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    })
}

export function topDishPhoto(photos) {
  return rankDishPhotos(photos)[0] || null
}
