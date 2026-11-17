import { checkoutLabel } from '../checkout/index.js';
import { itemCount } from './model/count.js';

export const cartLabel = `${checkoutLabel} (${itemCount})`;
