import { legacyClient } from '../../shared/api/legacy/index.js';
import { client } from '../../shared/api/current.js';

export const paymentClients = [legacyClient, client];
