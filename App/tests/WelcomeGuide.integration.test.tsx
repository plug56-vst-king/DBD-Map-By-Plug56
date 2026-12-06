import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LanguageProvider } from '../src/lib/Language';
import WelcomeGuide from '../src/components/WelcomeGuide';

vi.mock('../src/lib/DetectionContext', () => ({ useDetection: () => ({ settings: { closeShortcut: 'Alt+X' } }) }));
function mount() { return render(<LanguageProvider><WelcomeGuide /></LanguageProvider>); }
beforeEach(() => localStorage.clear());
afterEach(() => cleanup());

it('shows the guide once, supports Thai and uses the configured close shortcut', () => {
  const view = mount();
  expect(screen.getByRole('dialog', { name: 'Quick start' })).toBeTruthy();
  expect(screen.getAllByRole('note').map((note) => note.textContent).join(' ')).toContain('Windowed Fullscreen only:');
  expect(screen.getAllByRole('note').map((note) => note.textContent).join(' ')).toContain('English game text only:');
  fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'th' } });
  expect(screen.getByRole('dialog', { name: 'เริ่มต้นใช้งาน' })).toBeTruthy();
  expect(screen.getAllByRole('note').map((note) => note.textContent).join(' ')).toContain('ใช้ได้เฉพาะโหมด Windowed Fullscreen');
  expect(screen.getAllByRole('note').map((note) => note.textContent).join(' ')).toContain('ใช้ได้เฉพาะเกมภาษาอังกฤษ');
  expect(screen.getByText('Alt + X')).toBeTruthy();
  expect(screen.getByText(/กด Tab ค้างไว้/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'เข้าใจแล้ว' }));
  expect(localStorage.getItem('usage-guide-v6')).toBe('done');
  view.unmount(); mount();
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent(window, new Event('open-usage-guide'));
  expect(screen.getByRole('dialog', { name: 'เริ่มต้นใช้งาน' })).toBeTruthy();
});
