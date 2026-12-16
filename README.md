# DuoSync - Real-time Synchronized Spotify Listening

A full-stack, ultra-smooth, real-time synchronized Spotify listening web application designed for up to five people to listen to music together with shared playback controls and native-app responsiveness.

## Features

- 🎵 **Real-time Sync** - Sub-50ms latency using Supabase Realtime Broadcast + Presence
- 🎧 **Spotify Web Playback SDK** - Native browser playback with automatic device transfer
- 🔐 **PKCE OAuth 2.0** - Secure authentication with automatic token refresh
- 👥 **Private 5-Person Rooms** - 6-character codes or 1-click invite links
- ⚡ **Optimistic UI** - 0ms local feedback with Zustand state management
- 🎨 **Ambient Glow** - Dynamic background colors from album artwork
- 📱 **Mobile-First** - Responsive design with wake lock support
- 🎛️ **Full Playback Control** - Play/pause, seek, volume, shuffle, repeat, queue management
- 📚 **Spotify Playlists** - Browse your own playlists and play tracks or a full playlist for the room

## Tech Stack

- **Framework**: Next.js 14 (App Router) + TypeScript
- **Styling**: Tailwind CSS
- **Animation**: Framer Motion (60fps spring animations)
- **State**: Zustand (optimistic updates)
- **Real-time**: Supabase Realtime (Broadcast + Presence)
- **Music**: Spotify Web Playback SDK + Web API
- **Color Extraction**: fast-average-color
- **Icons**: Lucide React

## Quick Start

### 1. Clone and Install

```bash
cd duosync
npm install
```

### 2. Configure Environment

Copy `.env.example` to `.env.local` and fill in your credentials:

```bash
cp .env.example .env.local
```

Required environment variables:
- `NEXT_PUBLIC_SPOTIFY_CLIENT_ID` - From Spotify Developer Dashboard
- `NEXT_PUBLIC_REDIRECT_URI` - e.g., `http://localhost:3000/api/auth/callback`
- `NEXT_PUBLIC_SUPABASE_URL` - From Supabase project settings
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` - The `sb_publishable_...` key from Supabase Project Settings → API Keys
- `SUPABASE_SECRET_KEY` - The `sb_secret_...` key for server-side database access
- `SUPABASE_JWT_SECRET` - The legacy JWT secret used to sign short-lived Realtime authorization tokens

### 3. Set Up Spotify Developer Dashboard

1. Go to [Spotify Developer Dashboard](https://developer.spotify.com/dashboard/)
2. Create a new app
3. Add redirect URI: `http://localhost:3000/api/auth/callback`
4. Copy Client ID to `.env.local`

Required scopes (automatically requested):
- `streaming`
- `user-read-email`
- `user-read-private`
- `user-read-playback-state`
- `user-modify-playback-state`
- `playlist-read-private`
- `playlist-read-collaborative`

After playlist access is deployed, existing users must log out and reconnect Spotify to grant the new playlist permissions.

### 4. Set Up Supabase

1. Create a new project at [Supabase](https://supabase.com/)
2. Go to SQL Editor and run the schema from `supabase-schema.sql`
3. Run `supabase-migration-multi-guest-rooms.sql` in the SQL Editor to enable up to five participants per room. Run this migration on existing projects too.
4. Run `supabase-migration-room-cleanup.sql` in the SQL Editor to enable daily cleanup of stale guest memberships and rooms inactive for 24 hours. It schedules the cleanup for 03:00 in the database's cron timezone and preserves rooms with a recent member heartbeat.
5. After deploying the server-authenticated room API and setting its server-only credentials in every environment, run `supabase-migration-secure-room-access.sql` to enable RLS for room tables and authorize private Realtime channels.
6. Enable Realtime for `rooms` and `room_members` tables:
   - Go to Database → Replication
   - Enable replication for both tables
7. Copy the Project URL and `sb_publishable_...` key to `.env.local`.
8. Create a new `sb_secret_...` key in Project Settings → API Keys. Add it as `SUPABASE_SECRET_KEY` in `.env.local` and Vercel's Production/Preview environments.
9. In Project Settings → JWT Keys, open **Legacy JWT Secret** and add its value as `SUPABASE_JWT_SECRET` in `.env.local` and Vercel's Production/Preview environments. The current Realtime token signer uses this HS256 secret; do not use a public signing key.
10. Keep both server-side values private. Never expose them with a `NEXT_PUBLIC_` prefix or paste them into chat.

Room database operations now go through server routes that verify the caller's Spotify account. Direct browser access to `rooms` and `room_members` is denied by RLS. Realtime room channels use short-lived member-scoped tokens.

**Rollout warning:** RLS is project-wide. Do not apply the security migration while an older deployment still accesses room tables directly with the anon key. If Preview and Production share one Supabase project, coordinate the deployment and migration or use a separate Supabase project for Preview.

### 5. Run Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

## Project Structure

```
src/
├── app/
│   ├── api/auth/           # Authentication routes
│   │   ├── login/          # Initiate Spotify OAuth
│   │   ├── callback/       # Handle OAuth callback
│   │   └── refresh/        # Refresh access tokens
│   ├── room/[code]/        # Room join page
│   ├── globals.css         # Global styles
│   ├── layout.tsx          # Root layout
│   └── page.tsx            # Main page
├── components/
│   ├── Player.tsx          # Main player UI
│   ├── Room.tsx            # Room lobby & management
│   └── Search.tsx          # Track search panel
├── hooks/
│   ├── useSpotifyPlayer.ts # Spotify playback & sync logic
│   ├── useRoomSync.ts      # Room management
│   └── useWakeLock.ts      # Screen wake lock
├── lib/
│   ├── spotify.ts          # Spotify API utilities
│   └── supabase.ts         # Supabase client & channels
├── stores/
│   ├── authStore.ts        # Authentication state
│   ├── playerStore.ts      # Playback & UI state
│   └── roomStore.ts        # Room & member state
└── types/
    └── index.ts            # TypeScript definitions
```

## Key Implementation Details

### Optimistic Sync Engine

The sync engine uses a sophisticated approach for drift-free playback:

1. **0ms Optimistic Updates** - Local UI updates instantly via Zustand
2. **Broadcast Events** - Changes sent via Supabase Realtime Broadcast
3. **Drift Compensation** - Incoming events calculate latency (`Date.now() - updatedAt`)
4. **Smart Hard-Seek** - Only seeks if drift exceeds 1200ms
5. **Echo Prevention** - Events tagged with `senderId` + `eventId`
6. **60fps Progress** - `requestAnimationFrame` interpolation between sync events
7. **Debounced Seeking** - 300ms debounce prevents 429 errors

### Room Architecture

- **Presence Channels** - Live partner status (avatar, device, micro-statuses)
- **Broadcast Channels** - Playback events (play, pause, seek, queue changes)
- **Max 2 Users** - Enforced at database and application level
- **Host/Guest Roles** - Host creates room, guest joins via code/link

### Spotify Integration

- **PKCE Flow** - Secure OAuth without client secret exposure
- **Auto Token Refresh** - Background refresh 60s before expiry
- **Web Playback SDK** - Automatic device activation on room entry
- **Spotify Connect Fallback** - Control playback on mobile/desktop apps

## Deployment

### Vercel (Recommended)

1. Push to GitHub
2. Import project in Vercel
3. Add environment variables
4. Deploy

### Environment Variables for Production

```env
NEXT_PUBLIC_SPOTIFY_CLIENT_ID=your_client_id
NEXT_PUBLIC_REDIRECT_URI=https://your-domain.com/api/auth/callback
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
SUPABASE_JWT_SECRET=your_legacy_jwt_secret
```

Keep the last two values server-only in Vercel. Add them to every environment using the project; never prefix them with `NEXT_PUBLIC_`.

Update Spotify redirect URI in Developer Dashboard to match production URL.

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| Space | Play/Pause |
| ←/→ | Seek ±5s |
| ↑/↓ | Volume ±10% |
| Ctrl/Cmd + N | Next track |
| Ctrl/Cmd + P | Previous track |
| Ctrl/Cmd + S | Toggle shuffle |
| Ctrl/Cmd + R | Toggle repeat |
| Esc | Close search/modals |

## Browser Support

- Chrome 80+
- Firefox 75+
- Safari 14+
- Edge 80+

Requires Spotify Premium for full playback control.

## License

MIT License - feel free to use for your own projects!

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Submit a pull request

---

Built with ❤️ for music lovers who want to listen together.