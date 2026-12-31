import { Compass, Heart, MapPinned, Plus, UserRound } from 'lucide-react'

const TABS = [
  { id: 'discover', label: 'Discover', icon: MapPinned },
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'post', label: 'Post', icon: Plus },
  { id: 'activity', label: 'Activity', icon: Heart },
  { id: 'profile', label: 'Profile', icon: UserRound }
]

export default function BottomTabs({ active, unread = false, onTabClick }) {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-[70] border-t border-[var(--line)] bg-[var(--paper)]"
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
              aria-label={tab.id === 'activity' && unread ? 'Activity, new' : tab.label}
              aria-current={on ? 'page' : undefined}
              onClick={() => onTabClick?.(tab.id)}
              className={`relative flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium ${on ? 'text-[var(--brand)]' : 'text-[var(--mute)]'}`}
            >
              <span className="relative">
                <Icon aria-hidden="true" className="h-6 w-6" strokeWidth={1.75} />
                {tab.id === 'activity' && unread ? <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[var(--brand)]" /> : null}
              </span>
              {tab.label}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
