import { simulateInSeasonOdds } from '../../../utils/playoffSimulation';

/**
 * Ten thousand simulated seasons block the page for up to two seconds early in
 * the year, so run them in a worker. Without one, run here: slow beats absent.
 */
export function runPlayoffSimulation(input) {
    if (typeof Worker === 'undefined') return Promise.resolve(simulateInSeasonOdds(input));
    return new Promise(resolve => {
        const worker = new Worker(new URL('./playoffOdds.worker.js', import.meta.url), { type: 'module' });
        const finish = result => { worker.terminate(); resolve(result); };
        worker.onmessage = ({ data }) => finish(data);
        worker.onerror = () => finish(simulateInSeasonOdds(input));
        worker.postMessage(input);
    });
}
