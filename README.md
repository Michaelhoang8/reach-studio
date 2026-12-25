# Draw me something

Draw a picture, and a robot arm copies it. For every 2 mm of crayon, it works out where six motors have to be.

![A drawing of a house appears on the left while a robot arm draws it on the right](docs/images/drawing.webp)

**Try it:** download [`pen/index.html`](pen/index.html) and open it. It’s one file and works offline.

- **Draw your own** or start from a house, a cat, a star or a swirl.
- **See why it’s hard.** Turn every motor evenly from one dot to another and the crayon swings centimetres off the line.
- **Eight ways to touch one dot.** The arm can hold the crayon on the same spot in eight different poses. Four of them put its elbow through the table.
- **Save your drawing as a program** in the language a real UR5e arm reads. It hasn’t been tried on a real one, so run it in the maker’s simulator first.

## The workshop

The same arm in 3D. Say where its wrist should go, string a few poses into a motion, and play it back.

![The robot arm in 3D, with controls for where to put its wrist](docs/images/workshop.webp)

You only need Python 3.10 and a browser:

```sh
python run.py --port 8000
```

Open http://127.0.0.1:8000. There’s also a [flat arm](docs/legacy-README.md) at `/legacy/` that shows how an arm gets stuck when it’s perfectly straight.

<details>
<summary><b>Good to know</b></summary>

- The arm’s lengths are the ones [Universal Robots publishes](https://www.universal-robots.com/articles/ur/application-installation/dh-parameters-for-calculations-of-kinematics-and-dynamics/) for its UR5e. A real arm is measured one by one, and each is slightly different.
- The two pages find the joints in two ways. The drawing page solves for them exactly. The workshop guesses and improves, which also works for arms with no exact answer.
- Speed limits are respected. Weight, forces and the arm bumping into itself are not.
- Nothing here connects to a robot.
- More: [how it’s built](docs/ARCHITECTURE.md), [the maths](docs/NUMERICS.md), [how it was tested](docs/VALIDATION.md), [what it uses](docs/DEPENDENCIES.md).

</details>

## Checking it

```sh
npm test
python -m pip install numpy==2.3.5
python scripts/validate.py
```

The tests put 400 random poses in and check that each comes back out. They also check that the exact answers agree with the guessed ones, and that a drawing never leaves its line, breaks a speed limit or jumps. A separate program in Python checks 500 more poses with different maths.

Three.js is MIT. Fonts: Titan One and Quicksand, under the SIL Open Font License.
