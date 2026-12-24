import test from 'node:test'
import assert from 'node:assert/strict'
import { createSocialGraph } from './socialGraph.js'

function harness() {
  const users = []
  let stored = null
  let n = 0
  const social = createSocialGraph({
    readUsers: () => users,
    readGraph: () => stored,
    writeGraph: (next) => { stored = next },
    now: () => '2026-10-12T00:00:00.000Z',
    id: () => `id-${++n}`
  })
  function addUser(partial) {
    const user = { role: 'user', is_private: false, ...partial }
    users.push(user)
    return user
  }
  return { social, addUser, users }
}

test('a non-follower cannot read a private account, and an approved follower can', () => {
  const { social, addUser } = harness()
  const casey = addUser({ id: 'casey', name: 'Casey Public', username: 'casey' })
  const blair = addUser({ id: 'blair', name: 'Blair Private', username: 'blair', is_private: true })
  social.addPost(blair.id, { dish: 'Tonkotsu ramen', restaurant: 'Supper Land', caption: 'Rich pork broth' })
  social.addRating(blair.id, { dish_name: 'Tonkotsu ramen', restaurant_name: 'Supper Land', rating: 9, dish_id: 'ramen' })
  social.addList(blair.id, { name: 'Charlotte noodles', items: ['Tonkotsu ramen'] })

  const hidden = social.profile(casey.id, blair.id)
  assert.equal(hidden.body.canView, false)
  assert.equal(hidden.body.message, 'This account is private')
  assert.deepEqual(hidden.body.posts, [])
  assert.deepEqual(hidden.body.ratings, [])
  assert.deepEqual(hidden.body.lists, [])
  assert.deepEqual(hidden.body.activity, [])
  assert.equal(hidden.body.counts, null)
  assert.equal(JSON.stringify(hidden.body).includes('Rich pork broth'), false)
  assert.equal(social.contentFor(casey.id, blair.id, 'posts').status, 403)
  assert.equal(social.contentFor(casey.id, blair.id, 'ratings').status, 403)
  assert.equal(social.listRatings(casey.id, { userId: blair.id }).status, 403)
  assert.equal(social.listRatings(casey.id, { dishId: 'ramen' }).body.ratings.length, 0)
  assert.equal(social.connections(casey.id, blair.id, 'followers').body.private, true)
  assert.deepEqual(social.connections(casey.id, blair.id, 'following').body.users, [])
  assert.equal(social.feed(casey.id).body.posts.length, 0)

  const requested = social.follow(casey.id, blair.id)
  assert.equal(requested.body.status, 'pending')
  assert.equal(social.profile(casey.id, blair.id).body.canView, false)

  const declined = social.respond(blair.id, requested.body.requestId, 'decline')
  assert.equal(declined.body.status, 'declined')
  assert.equal(social.profile(casey.id, blair.id).body.canView, false)

  const again = social.follow(casey.id, blair.id)
  assert.equal(social.respond(blair.id, again.body.requestId, 'accept').body.status, 'accepted')
  const visible = social.profile(casey.id, blair.id)
  assert.equal(visible.body.canView, true)
  assert.equal(visible.body.posts[0].caption, 'Rich pork broth')
  assert.equal(visible.body.ratings[0].dish_name, 'Tonkotsu ramen')
  assert.equal(visible.body.lists[0].name, 'Charlotte noodles')
  assert.equal(visible.body.activity.length, 3)
  assert.equal(visible.body.counts.followers, 1)
  assert.equal(social.contentFor(casey.id, blair.id, 'posts').status, 200)
  assert.equal(social.listRatings(casey.id, { dishId: 'ramen' }).body.ratings.length, 1)
  assert.equal(social.feed(casey.id).body.posts[0].caption, 'Rich pork broth')
  assert.equal(social.connections(casey.id, blair.id, 'followers').body.users[0].id, casey.id)
})

test('a blocked user cannot find the account or send a follow request', () => {
  const { social, addUser } = harness()
  const casey = addUser({ id: 'casey', name: 'Casey Public', username: 'casey' })
  const blair = addUser({ id: 'blair', name: 'Blair Private', username: 'blair', is_private: true })
  social.addPost(blair.id, { caption: 'Secret tasting note' })
  social.block(blair.id, casey.id)

  const found = social.search(casey.id, 'blair')
  assert.equal(found.length, 0)
  assert.equal(social.search(blair.id, 'casey').length, 0)
  const follow = social.follow(casey.id, blair.id)
  assert.equal(follow.status, 403)
  assert.equal(follow.body.error, 'You cannot follow this account.')
  const profile = social.profile(casey.id, blair.id)
  assert.equal(profile.body.canView, false)
  assert.equal(profile.body.blocked, true)
  assert.deepEqual(profile.body.posts, [])
  assert.equal(JSON.stringify(profile.body).includes('Secret tasting note'), false)
})

test('a private rating stays hidden and a public 9.2 is a real score', () => {
  const { social, addUser } = harness()
  const casey = addUser({ id: 'casey', name: 'Casey', username: 'casey' })
  const blair = addUser({ id: 'blair', name: 'Blair', username: 'blair', is_private: true })
  const hidden = social.addRating(blair.id, { dish_name: 'Secret steak', restaurant_name: 'Blair Kitchen', rating: 10 })
  assert.equal(hidden.status, 201)
  assert.equal(social.foodScores(casey.id).body.dishes.some((row) => row.dish === 'Secret steak'), false)
  const review = social.rateDish(casey.id, { dish: 'Ribeye', restaurant: "Dean's Steakhouse", rating: 9.2, area: 'Charlotte', note: 'Worth ordering' })
  assert.equal(review.status, 201)
  assert.equal(review.body.rating.rating, 9.2)
  assert.equal(review.body.post.dish, 'Ribeye')
  const scores = social.foodScores(null).body
  assert.equal(scores.dishes[0].dish, 'Ribeye')
  assert.equal(scores.dishes[0].average, 9.2)
  assert.equal(scores.areas[0].area, 'Charlotte')
  const bad = social.addRating(casey.id, { dish_name: 'Ribeye', restaurant_name: "Dean's Steakhouse", rating: 11 })
  assert.equal(bad.status, 400)
})

test('a dish rating keeps an uploaded photo and refuses a photo that is not an image', () => {
  const { social, addUser } = harness()
  const casey = addUser({ id: 'casey', name: 'Casey', username: 'casey' })
  const saved = social.addRating(casey.id, {
    dish_name: 'Avocado Toast',
    restaurant_name: "Angeline's",
    rating: 8.5,
    photo: '/api/media/toast.jpg'
  })
  assert.equal(saved.status, 201)
  assert.equal(saved.body.rating.photo, '/api/media/toast.jpg')
  const folder = social.ratingFolder(casey.id, casey.id, "Angeline's")
  assert.equal(folder.body.ratings[0].photo, '/api/media/toast.jpg')
  const replaced = social.addRating(casey.id, {
    dish_name: 'Avocado Toast',
    restaurant_name: "Angeline's",
    rating: 9,
    photo: 'https://example.com/toast.jpg'
  })
  assert.equal(replaced.status, 200)
  assert.equal(replaced.body.rating.photo, 'https://example.com/toast.jpg')
  assert.equal(replaced.body.rating.rating, 9)
  const bad = social.addRating(casey.id, {
    dish_name: 'Eggs in Purgatory',
    restaurant_name: "Angeline's",
    rating: 7,
    photo: 'not-a-photo'
  })
  assert.equal(bad.status, 400)
  const huge = social.addRating(casey.id, {
    dish_name: 'Eggs in Purgatory',
    restaurant_name: "Angeline's",
    rating: 7,
    photo: `data:image/jpeg;base64,${'a'.repeat(500000)}`
  })
  assert.equal(huge.status, 400)
  assert.equal(social.ratingFolder(casey.id, casey.id, "Angeline's").body.ratings.length, 1)
})

test('a dish rating updates its restaurant folder and an empty folder disappears', () => {
  const { social, addUser } = harness()
  const casey = addUser({ id: 'casey', name: 'Casey', username: 'casey' })
  const blair = addUser({ id: 'blair', name: 'Blair', username: 'blair', is_private: true })
  social.rateDish(casey.id, { dish: 'Double Dip', restaurant: '131 Main', rating: 8, note: 'Rich' })
  social.rateDish(casey.id, { dish: 'Double Dip', restaurant: '131 Main', rating: 9.5, note: 'Even better' })
  social.rateDish(casey.id, { dish: 'Burger', restaurant: '131 Main', rating: 7 })
  const folders = social.ratingFolders(casey.id, casey.id)
  assert.equal(folders.body.folders.length, 1)
  assert.equal(folders.body.folders[0].restaurant, '131 Main')
  assert.equal(folders.body.folders[0].count, 2)
  assert.equal(folders.body.folders[0].average, 8.3)
  const open = social.ratingFolder(casey.id, casey.id, '131 Main')
  assert.deepEqual(open.body.ratings.map((rating) => rating.dish_name), ['Double Dip', 'Burger'])
  assert.equal(open.body.ratings[0].rating, 9.5)
  assert.equal(open.body.ratings[0].note, 'Even better')
  const exported = social.exportRatings(casey.id, 'csv')
  assert.match(exported.body.content, /131 Main,Double Dip,9.5/)
  assert.equal(social.ratingFolders(blair.id, casey.id).status, 200)
  social.addRating(blair.id, { dish_name: 'Secret steak', restaurant_name: 'Blair Kitchen', rating: 10 })
  assert.equal(social.ratingFolders(casey.id, blair.id).status, 403)
  assert.equal(social.follow(casey.id, blair.id).body.status, 'pending')
  const request = social.incoming(blair.id).body.requests[0]
  social.respond(blair.id, request.id, 'accept')
  assert.equal(social.ratingFolders(casey.id, blair.id).body.folders[0].restaurant, 'Blair Kitchen')
  const removed = social.deleteRating(casey.id, open.body.ratings[0].id)
  assert.equal(removed.status, 200)
  social.deleteRating(casey.id, open.body.ratings[1].id)
  assert.equal(social.ratingFolders(casey.id, casey.id).body.folders.length, 0)
  assert.equal(social.ratingFolder(casey.id, casey.id, '131 Main').status, 404)
})

test('deleting an account removes that person from scores, the feed, and follows', () => {
  const { social, addUser } = harness()
  const casey = addUser({ id: 'casey', name: 'Casey', username: 'casey' })
  const blair = addUser({ id: 'blair', name: 'Blair', username: 'blair' })
  social.follow(blair.id, casey.id)
  social.rateDish(casey.id, { dish: 'Ribeye', restaurant: "Dean's Steakhouse", rating: 9.2, area: 'Charlotte' })
  const post = social.addPost(casey.id, { caption: 'Night out', restaurant: "Dean's Steakhouse", photo: '/api/media/a.jpg' })
  social.likePost(blair.id, post.body.post.id)
  social.addComment(blair.id, post.body.post.id, 'Looks good')
  const kept = social.addPost(blair.id, { caption: 'Still here', photo: '/api/media/b.jpg' })
  social.purge(casey.id)
  assert.equal(social.foodScores(blair.id).body.dishes.some((row) => row.dish === 'Ribeye'), false)
  assert.equal(social.feed(blair.id).body.posts.some((row) => row.caption === 'Night out'), false)
  assert.equal(social.feed(blair.id).body.posts.some((row) => row.id === kept.body.post.id), true)
  assert.equal(social.listComments(blair.id, post.body.post.id).status, 404)
  assert.equal(social.connections(blair.id, blair.id, 'following').body.users.length, 0)
  assert.equal(social.ratingFolders(casey.id, casey.id).body.folders.length, 0)
})

test('the feed hides private posts, a like toggles, and a blocked caption is refused', () => {
  const { social, addUser } = harness()
  const casey = addUser({ id: 'casey', name: 'Casey', username: 'casey' })
  const blair = addUser({ id: 'blair', name: 'Blair', username: 'blair', is_private: true })
  const drew = addUser({ id: 'drew', name: 'Drew', username: 'drew' })
  assert.equal(social.addPost(blair.id, { caption: 'fuck this place', photo: '/api/media/abc.jpg' }).status, 400)
  const hidden = social.addPost(blair.id, { caption: 'Private supper', restaurant: 'Supper Land', photo: '/api/media/abc.jpg' })
  assert.equal(hidden.status, 201)
  assert.equal(social.feed(casey.id).body.posts.some((post) => post.caption === 'Private supper'), false)
  social.follow(casey.id, drew.id)
  const post = social.addPost(drew.id, { caption: 'Demo · pasta night', restaurant: '131 Main', dish: 'Double Dip', rating: 8, photo: 'https://example.com/pasta.jpg', demo: true })
  const liked = social.likePost(casey.id, post.body.post.id)
  assert.equal(liked.body.post.liked, true)
  assert.equal(liked.body.post.likeCount, 1)
  assert.equal(social.likePost(casey.id, post.body.post.id).body.post.liked, false)
  social.likePost(casey.id, post.body.post.id)
  const comment = social.addComment(casey.id, post.body.post.id, 'Looks great')
  assert.equal(comment.status, 201)
  assert.equal(social.addComment(casey.id, post.body.post.id, 'shit').status, 400)
  assert.equal(social.listComments(casey.id, post.body.post.id).body.comments.length, 1)
  assert.equal(social.listNotifications(drew.id).body.notifications.some((item) => item.type === 'like'), true)
  assert.equal(social.listNotifications(drew.id).body.notifications.some((item) => item.type === 'comment' && item.text === 'Looks great'), true)
  assert.equal(social.listNotifications(drew.id).body.notifications.find((item) => item.type === 'like').photo, 'https://example.com/pasta.jpg')
  assert.equal(social.listNotifications(casey.id).body.notifications.length, 0)
  assert.equal(social.listNotifications(drew.id).body.unread > 0, true)
  social.markNotificationsRead(drew.id)
  assert.equal(social.listNotifications(drew.id).body.unread, 0)
  assert.equal(social.feed(casey.id).body.posts[0].restaurant, '131 Main')
  assert.equal(social.deletePost(casey.id, post.body.post.id).status, 403)
  assert.equal(social.deletePost(drew.id, post.body.post.id).status, 200)
  assert.equal(social.postsFor(casey.id, blair.id).status, 403)
})

test('the most-liked dish photo is first, and another person can like, comment, and save it', () => {
  const { social, addUser } = harness()
  const casey = addUser({ id: 'casey', name: 'Casey', username: 'casey' })
  const blair = addUser({ id: 'blair', name: 'Blair', username: 'blair' })
  const quiet = social.addPost(casey.id, { dish: 'House Burger', restaurant: 'Oak', caption: 'Quiet burger', photo: '/api/media/quiet.jpg' })
  const popular = social.addPost(casey.id, { dish: 'House Burger', restaurant: 'Oak', caption: 'Popular burger', photo: '/api/media/popular.jpg' })
  for (let i = 0; i < 50; i += 1) {
    const fan = addUser({ id: `fan-${i}`, name: `Fan ${i}`, username: `fan${i}` })
    social.likePost(fan.id, quiet.body.post.id)
  }
  for (let i = 0; i < 100; i += 1) {
    const fan = addUser({ id: `hero-${i}`, name: `Hero ${i}`, username: `hero${i}` })
    social.likePost(fan.id, popular.body.post.id)
  }
  const photos = social.dishPhotos(blair.id, 'Oak', 'House Burger')
  assert.equal(photos.body.top.photo, '/api/media/popular.jpg')
  assert.equal(photos.body.top.likeCount, 100)
  assert.equal(photos.body.photos[1].likeCount, 50)

  const liked = social.likePost(blair.id, popular.body.post.id)
  assert.equal(liked.body.post.liked, true)
  assert.equal(liked.body.post.likeCount, 101)
  const comment = social.addComment(blair.id, popular.body.post.id, 'That burger looks perfect')
  assert.equal(comment.status, 201)
  const saved = social.savePlace(blair.id, { kind: 'post', name: popular.body.post.id, restaurant: '' })
  assert.equal(saved.status, 201)
  assert.equal(social.dishPhotos(blair.id, 'Oak', 'House Burger').body.top.saved, true)
  const unsaved = social.savePlace(blair.id, { kind: 'post', name: popular.body.post.id, restaurant: '' })
  assert.equal(unsaved.body.saved, false)
  const feed = social.feed(blair.id).body.posts.find((post) => post.id === popular.body.post.id)
  assert.equal(feed.liked, true)
  assert.equal(feed.commentCount, 1)
})

test('public follow is instant and search cards omit private content', () => {
  const { social, addUser } = harness()
  const casey = addUser({ id: 'casey', name: 'Casey Public', username: 'casey', email: 'casey@example.com' })
  addUser({ id: 'blair', name: 'Blair Private', username: 'blair', is_private: true, email: 'blair@example.com' })
  social.addPost('blair', { caption: 'Do not leak this caption' })

  const follow = social.follow(casey.id, 'casey')
  assert.equal(follow.status, 400)

  const drew = addUser({ id: 'drew', name: 'Drew Open', username: 'drew', email: 'drew@example.com' })
  social.addPost(drew.id, { caption: 'Public bowl' })
  assert.equal(social.follow(casey.id, drew.id).body.status, 'following')
  assert.equal(social.profile(casey.id, drew.id).body.posts[0].caption, 'Public bowl')

  const cards = social.search(casey.id, 'blair')
  assert.equal(cards.length, 1)
  assert.equal(cards[0].username, 'blair')
  assert.equal(cards[0].is_private, true)
  assert.equal('email' in cards[0], false)
  assert.equal(JSON.stringify(cards).includes('Do not leak'), false)
  assert.equal(JSON.stringify(cards).includes('blair@example.com'), false)
})
