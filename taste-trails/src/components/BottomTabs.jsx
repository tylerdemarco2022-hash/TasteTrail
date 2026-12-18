import { Compass, Home, Plus, Search, UserRound } from 'lucide-react'

const TABS = [
  { id: 'feed', label: 'Feed', icon: Home },
  { id: 'discover', label: 'Discover', icon: Compass },
  { id: 'post', label: 'Post', icon: Plus },
  { id: 'search', label: 'Search', icon: Search },
  { id: 'profile', label: 'Profile', icon: UserRound }
]

export default function BottomTabs({ active, onTabClick }) {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 bg-[var(--paper)]/95 backdrop-blur"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      aria-label="Main"
    >
      <div className="mx-auto flex max-w-lg">
        {TABS.map((tab) => {
          const Icon = tab.icon
          const on = active === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              aria-label={tab.label}
              aria-current={on ? 'page' : undefined}
              onClick={() => onTabClick?.(tab.id)}
              className={`flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium ${on ? 'text-[var(--brand)]' : 'text-[var(--mute)]'}`}
            >
              <Icon aria-hidden="true" className="h-6 w-6" strokeWidth={1.75} />
              {tab.label}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
