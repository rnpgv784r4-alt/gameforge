# Jump envelope for Lava Leap, replicating engine.js integration (dt = 1/60):
#   spd = 3 + speed*0.7, g = 12 + gravity*3, jv = sqrt(2 g (0.8 + jump*0.3))
#   air control: v += (spd - v) * min(1, 6 dt); jump vy = jv; air jump vy = 0.9 jv (once)
#   dash: v_h = max(18, 2.4 spd) for 0.2 s, gravity x0.3 while dashing, vy = max(vy, 1.5), one air dash
#   step-up: moving sideways into a box whose top is <= 0.45 above the feet while vy <= 0.5 snaps on top
import math
SPEED, JUMP, GRAV = 6, 6, 5
spd = 3 + SPEED * 0.7; g = 12 + GRAV * 3; jv = math.sqrt(2 * g * (0.8 + JUMP * 0.3))
DT = 1 / 60; R = 0.4; STEP = 0.45

def reach(rise, double=False, dash=False, dj_at=None):
    """Max horizontal travel of the player's centre from take-off until it can land on a top `rise` above
    the take-off top (feet >= top, or within STEP below it while vy <= 0.5). Starts at full run speed."""
    x = 0.0; y = 0.0; vy = jv; vx = spd; t = 0; air_j = 0; dash_t = 0; dashed = False; best = None
    for i in range(1, 400):
        t += DT
        if double and air_j == 0 and ((dj_at is None and vy <= 0) or (dj_at is not None and t >= dj_at)):
            vy = jv * 0.9; air_j = 1
        if dash and not dashed and vy <= 0 and (not double or air_j):
            dashed = True; dash_t = 0.2; vx = max(18, spd * 2.4); vy = max(vy, 1.5)
        if dash_t > 0: dash_t -= DT
        else: vx += (spd - vx) * min(1, 6 * DT)
        vy = max(-40, vy - g * DT * (0.3 if dash_t > 0 else 1))
        x += vx * DT; y += vy * DT
        if y >= rise or (y >= rise - STEP and vy <= 0.5): best = x
        if y < rise - STEP and vy < 0: break
    return best

if __name__ == '__main__':
    print(f'spd {spd:.2f} m/s  g {g} m/s2  jv {jv:.2f} m/s  single apex {jv*jv/2/g:.2f} m  double apex ~{jv*jv/2/g + (0.9*jv)**2/2/g:.2f} m')
    for rise in [-6, -4, -2, -1, 0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4]:
        s = reach(rise); d = max((reach(rise, True, dj_at=k*0.05) or 0) for k in range(1, 18)) or None
        da = reach(rise, False, True)
        f = lambda v: f'{v:5.2f}' if v else '  -- '
        print(f'rise {rise:5.1f} m: single {f(s)}  double {f(d)}  single+dash {f(da)}')
