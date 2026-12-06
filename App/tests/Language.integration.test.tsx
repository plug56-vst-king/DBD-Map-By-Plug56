import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { LanguageProvider } from '../src/lib/Language';
import Sidebar from '../src/layout/Sidebar';
import Settings from '../src/pages/GlobalSettingsPage';
import { DEFAULT_DETECTION_SETTINGS } from '../src/lib/DetectionSettings';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn().mockResolvedValue(false), convertFileSrc: (v: string) => v }));
vi.mock('@tauri-apps/api/event', () => ({ emit: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: vi.fn() }));
vi.mock('../src/components/AppUpdateNotice', () => ({ AppUpdateSettings: () => null }));
vi.mock('../src/components/DetectionRegionEditor', () => ({ default: () => null }));
vi.mock('../src/components/OverlayPositionEditor', () => ({ default: () => null }));
vi.mock('../src/lib/DetectionContext', () => ({ useDetection: () => ({
  images: [], lastMatch: null, settings: DEFAULT_DETECTION_SETTINGS, windows: [],
  refreshWindows: vi.fn(), updateSettings: vi.fn(), addRegion: vi.fn(), updateRegion: vi.fn(),
  removeRegion: vi.fn(), setScanShortcut: vi.fn(), setCloseShortcut: vi.fn(),
}) }));

function mount() { return render(<MemoryRouter><LanguageProvider><Sidebar /><Settings /></LanguageProvider></MemoryRouter>); }
beforeEach(() => localStorage.clear());
afterEach(() => cleanup());

it('changes the settings and navigation to Thai immediately and remembers it', () => {
  const view = mount();
  expect(screen.getByRole('link', { name: 'Gallery' })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'th' } });
  expect(screen.getByRole('link', { name: 'แกลเลอรี' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'ตั้งค่า' })).toBeTruthy();
  expect(localStorage.getItem('interface-language')).toBe('th');
  view.unmount(); mount();
  expect(screen.getByRole('link', { name: 'แกลเลอรี' })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('ภาษา'), { target: { value: 'en' } });
  expect(screen.getByRole('link', { name: 'Gallery' })).toBeTruthy();
  expect(localStorage.getItem('interface-language')).toBe('en');
});

it('uses English if a stored language is invalid', () => {
  localStorage.setItem('interface-language', 'unknown');
  mount();
  expect(screen.getByLabelText('Language')).toBeTruthy();
});

it('updates the interface when another app window changes the language', () => {
  mount();
  fireEvent(window, new StorageEvent('storage', { key: 'interface-language', newValue: 'th' }));
  expect(screen.getByRole('link', { name: 'แกลเลอรี' })).toBeTruthy();
});
