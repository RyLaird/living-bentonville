/** Reads the city's ride network and finds rides off the main thread, so the map keeps moving. */
import { Router, type PlanAsk, type RideFile } from './router.ts';
const post = postMessage as unknown as (m: unknown) => void;
const ready = (async () => { const r = await fetch('/city/o/ride.json', { cache: 'no-cache' }); if (!r.ok) throw new Error(String(r.status)); return new Router((await r.json()) as RideFile); })();
ready.then((R) => post({ ready: true, systems: R.systems }), () => post({ ready: false }));
onmessage = async (e: MessageEvent<{ id: number; ask: PlanAsk }>) => { const { id, ask } = e.data; try { post({ id, plan: (await ready).plan(ask) }); } catch (err) { post({ id, error: String(err) }); } };
