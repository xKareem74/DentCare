// Mock for Electron APIs in renderer process tests
const electronMock = {
  ipcRenderer: {
    invoke: jest.fn(),
    on: jest.fn(),
    send: jest.fn(),
    removeListener: jest.fn(),
  },
};

module.exports = electronMock;
