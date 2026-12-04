import { adapterKey } from '../../shared/realtime-events.constants.js';

describe('Socket.IO adapter channel prefix', () => {
  it('production, on Redis database 0, keeps the library default', () => {
    expect(adapterKey('redis://localhost:6379')).toBe('socket.io');
    expect(adapterKey('redis://:secret@cache:6379/0')).toBe('socket.io');
  });

  it('another database gets its own prefix, since pub/sub ignores the database number', () => {
    expect(adapterKey('redis://localhost:6380/15')).toBe('socket.io-db15');
    expect(adapterKey('redis://localhost:6380/14')).not.toBe(
      adapterKey('redis://localhost:6380/15'),
    );
  });
});
