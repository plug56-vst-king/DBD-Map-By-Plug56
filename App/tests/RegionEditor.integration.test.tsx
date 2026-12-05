import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import DetectionRegionEditor from '../src/components/DetectionRegionEditor';
import { DEFAULT_REGIONS } from '../src/lib/DetectionSettings';
const mock = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mock.invoke }));
const update = vi.fn();
function mount() {
  render(<DetectionRegionEditor regions={DEFAULT_REGIONS} windowTitle="DeadByDaylight" onUpdate={update} onAdd={vi.fn()} onRemove={vi.fn()} onReset={vi.fn()} />);
}
beforeEach(() => {
  mock.invoke.mockReset(); update.mockReset();
  mock.invoke.mockResolvedValue({ imageUrl: 'data:image/png;base64,test', width: 1920, height: 1080 });
  class Pointer extends MouseEvent { pointerId: number; constructor(name: string, params: PointerEventInit = {}) { super(name,params); this.pointerId=params.pointerId ?? 1; } }
  vi.stubGlobal('PointerEvent',Pointer);
  Object.defineProperty(HTMLElement.prototype,'setPointerCapture',{ configurable:true,value:vi.fn() });
  Object.defineProperty(HTMLElement.prototype,'hasPointerCapture',{ configurable:true,value:()=>true });
  Object.defineProperty(HTMLElement.prototype,'releasePointerCapture',{ configurable:true,value:vi.fn() });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
async function capture() {
  fireEvent.click(screen.getByRole('button',{name:'Capture game'}));
  await screen.findByAltText('Captured game window for placing scan regions');
  const canvas=screen.getByTestId('region-canvas');
  vi.spyOn(canvas,'getBoundingClientRect').mockReturnValue({ left:0,top:0,width:1000,height:500,right:1000,bottom:500,x:0,y:0,toJSON(){} });
  return canvas;
}
it('drawing commits normalized coordinates once on release, not while dragging',async () => {
  mount(); const canvas=await capture();
  fireEvent.pointerDown(canvas,{button:0,clientX:100,clientY:50,pointerId:1});
  fireEvent.pointerMove(canvas,{clientX:400,clientY:200,pointerId:1});
  expect(update).not.toHaveBeenCalled();
  fireEvent.pointerUp(canvas,{clientX:400,clientY:200,pointerId:1});
  expect(update).toHaveBeenCalledTimes(1);
  const [index,rect]=update.mock.calls[0];
  expect(index).toBe(0); expect(rect.x).toBeCloseTo(0.1);expect(rect.y).toBeCloseTo(0.1);
  expect(rect.width).toBeCloseTo(0.3);expect(rect.height).toBeCloseTo(0.3);
});
it('cancelled drags do not alter saved regions and keyboard placement remains available',async () => {
  mount();const canvas=await capture();
  const box=screen.getByRole('group',{name:/Region 1: arrow keys/});
  fireEvent.pointerDown(box,{button:0,clientX:100,clientY:100,pointerId:1});
  fireEvent.pointerMove(canvas,{clientX:800,clientY:200,pointerId:1});
  fireEvent.pointerCancel(canvas,{pointerId:1});
  expect(update).not.toHaveBeenCalled();
  fireEvent.keyDown(box,{key:'ArrowRight'});
  expect(update.mock.calls[0][1].x).toBeCloseTo(DEFAULT_REGIONS[0].x+0.005);
});
it('a missing game reports recovery instructions without changing regions',async () => {
  mock.invoke.mockRejectedValue(new Error('Open or restore the game, or load a screenshot instead.'));
  mount();fireEvent.click(screen.getByRole('button',{name:'Capture game'}));
  expect((await screen.findByRole('alert')).textContent).toContain('load a screenshot');
  expect(update).not.toHaveBeenCalled();
});
it('unsupported screenshot formats are rejected locally',async () => {
  mount();
  await act(async () => fireEvent.change(screen.getByLabelText('Load screenshot'),{target:{files:[new File(['bad'],'bad.svg',{type:'image/svg+xml'})]}}));
  expect((await screen.findByRole('alert')).textContent).toContain('PNG, JPEG or WebP');
  expect(mock.invoke).not.toHaveBeenCalled();
});
