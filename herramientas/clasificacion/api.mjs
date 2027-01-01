import { remote } from './postgres.mjs';
import { raceReceiver } from './receptor.mjs';

export default raceReceiver(remote());
