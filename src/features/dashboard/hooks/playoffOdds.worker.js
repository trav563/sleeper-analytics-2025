import { simulateInSeasonOdds } from '../../../utils/playoffSimulation';

self.onmessage = ({ data }) => self.postMessage(simulateInSeasonOdds(data));
