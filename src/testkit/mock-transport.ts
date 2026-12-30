import type { Next, Returned, Started, Transport } from '../index.js';

type Handler<Arrival> = (arrival: Arrival) => Promise<Next>;

/** Holds the one function that the core sets for an event. */
function eventOf<Arrival>() {
  const set: Handler<Arrival>[] = [];
  return {
    register: (handler: Handler<Arrival>) => {
      if (set.push(handler) > 1) throw new Error('This event has a function already.');
    },
    arrive: async (arrival: Arrival): Promise<Next> => {
      const [handler] = set;
      if (handler === undefined) throw new Error('The core has set no function for this event.');
      return handler(arrival);
    },
  };
}

/** A transport without a server, for tests. `start` and `comeBack` do what a browser would at its routes. */
export function mockTransport() {
  const [started, returned] = [eventOf<Started>(), eventOf<Returned>()];
  const transport: Transport = {
    start: async () => Promise.resolve(),
    stop: async () => Promise.resolve(),
    signInUrl: (connector, id) => `https://app.example.com/crm/${connector}/sign-in/${id}`,
    returnUrl: (connector) => `https://app.example.com/crm/${connector}/return`,
    onSignInStarted: started.register,
    onSignInReturned: returned.register,
  };
  return {
    transport,
    /** A browser opens the address of `signInUrl`. */
    start: started.arrive,
    /** A CRM sends a browser to the address of `returnUrl`. */
    comeBack: returned.arrive,
  };
}
