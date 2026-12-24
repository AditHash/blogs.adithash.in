"use client";

import { useEffect, useRef, useState } from "react";

const EXTRA_LIMIT = 30;
const DRAG_THRESHOLD = 6;
const WALL = 200;

/**
 * Lets the shapes fall, pile up and be thrown. The shapes are ordinary links rendered by the
 * server, so they also work as a simple list when this never runs.
 */
export default function Drop({ children, shapes, extras }) {
  const stage = useRef(null);
  const pile = useRef(null);
  const world = useRef(null);
  const [state, setState] = useState("waiting");
  const [dropped, setDropped] = useState([]);

  useEffect(() => {
    let stopped = false;
    let stop = () => {};
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const physics = still ? Promise.reject(new Error("Reduced motion")) : import("matter-js");
    physics.then(
      ({ default: Matter }) => {
        if (stopped) return;
        // Sizes are read while the shapes are still laid out as a list.
        world.current = createWorld(Matter, stage.current);
        for (const shape of pile.current.children) world.current.add(shape);
        stop = world.current.stop;
        setState("live");
      },
      () => setState("still"),
    );
    return () => {
      stopped = true;
      stop();
      world.current = null;
    };
  }, []);

  useEffect(() => {
    const last = dropped.at(-1);
    if (last) world.current?.add(pile.current.lastElementChild, last);
  }, [dropped]);

  const dropAnother = (event) => {
    if (state !== "live" || dropped.length >= EXTRA_LIMIT) return;
    if (event.target.closest("a, button, .drop-shape") || String(getSelection())) return;
    const box = stage.current.getBoundingClientRect();
    setDropped((all) => [...all, { x: event.clientX - box.left, y: event.clientY - box.top }]);
  };

  return (
    // The click only adds decoration, so there is nothing for a keyboard to miss.
    <div ref={stage} className="drop" data-full-bleed="" data-state={state} onClick={dropAnother}>
      {children}
      <nav ref={pile} aria-label="Topics and links" className="drop-pile">
        {shapes}
        {dropped.map((_, index) => (
          <span key={index} aria-hidden="true" className="drop-shape size-10 rounded-full sm:size-14" style={{ background: extras[index % extras.length].fill }}>
            {extras[index % extras.length].icon}
          </span>
        ))}
      </nav>
    </div>
  );
}

function createWorld(Matter, stage) {
  const { Bodies, Body, Composite, Constraint, Engine, Sleeping } = Matter;
  const engine = Engine.create({ enableSleeping: true, gravity: { y: 1.1 } });
  const items = [];
  let frame = 0;
  let previous = 0;
  let walls = [];

  const draw = () => {
    for (const { body, element, width, height } of items) {
      element.style.transform = `translate(${body.position.x - width / 2}px, ${body.position.y - height / 2}px) rotate(${body.angle}rad)`;
    }
  };
  const tick = (now) => {
    // A frame can be stamped slightly before the moment it was requested.
    Engine.update(engine, Math.min(Math.max(now - previous, 4), 1000 / 30));
    previous = now;
    draw();
    // Nothing runs while every shape is at rest.
    frame = items.some(({ body }) => !body.isSleeping) ? requestAnimationFrame(tick) : 0;
  };
  const wake = () => {
    for (const { body } of items) Sleeping.set(body, false);
    if (!frame) {
      previous = performance.now();
      frame = requestAnimationFrame(tick);
    }
  };

  const build = () => {
    const { clientWidth: width, clientHeight: height } = stage;
    Composite.remove(engine.world, walls);
    const fixed = { isStatic: true, friction: 0.6 };
    walls = [
      Bodies.rectangle(width / 2, height + WALL / 2, width + WALL * 4, WALL, fixed),
      Bodies.rectangle(-WALL / 2, 0, WALL, height * 6, fixed),
      Bodies.rectangle(width + WALL / 2, 0, WALL, height * 6, fixed),
    ];
    Composite.add(engine.world, walls);
    for (const { body, width: w, height: h } of items) {
      Body.setPosition(body, {
        x: Math.min(Math.max(body.position.x, w / 2), width - w / 2),
        y: Math.min(body.position.y, height - h / 2),
      });
    }
    wake();
  };

  const add = (element, at) => {
    const { offsetWidth: width, offsetHeight: height } = element;
    const room = stage.clientWidth - width;
    // Each starting shape falls a little after the one before it.
    const position = at ?? { x: width / 2 + Math.random() * room, y: -80 - items.length * 70 };
    const options = { restitution: 0.35, friction: 0.35, frictionAir: 0.012, density: 0.0012 };
    const body =
      Math.abs(width - height) < 2 && getComputedStyle(element).borderRadius !== "14px"
        ? Bodies.circle(position.x, position.y, width / 2, options)
        : Bodies.rectangle(position.x, position.y, width, height, { ...options, chamfer: { radius: Math.min(height / 2 - 1, 22) } });
    Body.setAngle(body, (Math.random() - 0.5) * 0.7);
    Composite.add(engine.world, body);
    items.push({ element, body, width, height });
    wake();
  };

  let held = null;
  const point = (event) => {
    const box = stage.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const onDown = (event) => {
    const item = items.find(({ element }) => element.contains(event.target));
    if (!item || event.button) return;
    const start = point(event);
    const spring = Constraint.create({
      pointA: { ...start },
      bodyB: item.body,
      pointB: { x: start.x - item.body.position.x, y: start.y - item.body.position.y },
      length: 0,
      stiffness: 0.12,
      damping: 0.08,
    });
    held = { start, spring, id: event.pointerId, moved: false };
    Composite.add(engine.world, spring);
    wake();
  };
  const onMove = (event) => {
    if (held?.id !== event.pointerId) return;
    const now = point(event);
    held.spring.pointA = now;
    held.moved ||= Math.hypot(now.x - held.start.x, now.y - held.start.y) > DRAG_THRESHOLD;
    wake();
  };
  const onUp = (event) => {
    if (held?.id !== event.pointerId) return;
    Composite.remove(engine.world, held.spring);
    // Letting go of a thrown shape must not also open its link.
    if (held.moved) {
      const block = (click) => {
        click.preventDefault();
        click.stopPropagation();
      };
      addEventListener("click", block, { capture: true, once: true });
      setTimeout(() => removeEventListener("click", block, { capture: true }), 0);
    }
    held = null;
  };
  const onDragStart = (event) => event.preventDefault();

  const resize = new ResizeObserver(build);
  resize.observe(stage);
  stage.addEventListener("pointerdown", onDown);
  stage.addEventListener("dragstart", onDragStart);
  addEventListener("pointermove", onMove);
  addEventListener("pointerup", onUp);
  addEventListener("pointercancel", onUp);

  return {
    add,
    stop() {
      cancelAnimationFrame(frame);
      resize.disconnect();
      stage.removeEventListener("pointerdown", onDown);
      stage.removeEventListener("dragstart", onDragStart);
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerup", onUp);
      removeEventListener("pointercancel", onUp);
      Engine.clear(engine);
    },
  };
}
