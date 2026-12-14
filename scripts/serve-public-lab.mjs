import { createPublicLab } from '../server/public-lab.mjs';

createPublicLab(process.env).listen(4174, '0.0.0.0');
