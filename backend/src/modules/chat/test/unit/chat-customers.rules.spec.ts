import {
  stillNamed,
  uniqueCustomers,
} from '../../shared/chat-customers.rules.js';

/** Decided 22/12/2026 (owner): customers tagged in chat messages. */
describe('customers tagged in a message', () => {
  const lan = { kind: 'LEAD' as const, id: '1', name: 'Nguyễn Thị Lan' };
  const minh = { kind: 'CLIENT' as const, id: '1', name: 'Trần Minh' };

  it('keeps each customer once; a lead and a client with one id stay apart', () => {
    expect(uniqueCustomers([lan, minh, lan])).toEqual([lan, minh]);
  });

  it('a name deleted from the text is no longer tagged', () => {
    expect(stillNamed('Gọi giúp em @Nguyễn Thị Lan nhé', [lan, minh])).toEqual([
      lan,
    ]);
    expect(stillNamed('Gọi giúp em Nguyễn Thị Lan', [lan])).toEqual([]);
  });
});
