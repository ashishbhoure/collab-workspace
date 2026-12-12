// Server-side calls use the internal service URL (e.g. http://api:4000 in Docker);
// NEXT_PUBLIC_API_URL is what the browser uses.
const API = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

async function getApiStatus(): Promise<string> {
  try {
    const res = await fetch(`${API}/health`, { cache: 'no-store' });
    const data = await res.json();
    return data.status;
  } catch {
    return 'unreachable';
  }
}

export default async function Home() {
  const status = await getApiStatus();
  return (
    <main style={{ maxWidth: 640, margin: '4rem auto', padding: '0 1rem' }}>
      <h1>Collab Workspace</h1>
      <p>Real-time collaborative documents. Scaffold is running.</p>
      <p>
        API status: <strong>{status}</strong>
      </p>
    </main>
  );
}
