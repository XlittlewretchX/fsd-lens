import { itemCount } from '../../features/cart/index.js';
import { itemCount as internalCount } from '../../features/cart/model/count.js';

export const cartTitle = `Cart (${itemCount}/${internalCount})`;
