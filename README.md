# PolyTrace

**PolyTrace** is a sleek, scientific curve-fitting web application inspired by Desmos. It allows users to draw freehand curves or place points on an infinite canvas, and automatically computes the best-fit polynomial equation in real time using least-squares regression.

## Features

- **Infinite Canvas:** Pan, zoom, and explore effortlessly.
- **5 Precision Tools:** 
  - 🖌️ **Freehand Draw** (with Chaikin smoothing)
  - 📏 **Straight Line**
  - 📍 **Place Points**
  - ✋ **Move & Drag Points**
  - 🧽 **Eraser**
- **Real-Time Polynomial Regression:** Calculates exact polynomial fits from degree 1 (linear) to 9 (nonic).
- **Auto Degree Detection:** Automatically identifies the optimal polynomial degree using Adjusted R² and Bayesian Information Criterion (BIC).
- **Export Options:** Instantly copy the generated equation as clean plain-text or LaTeX.
- **Scientific Interface:** Minimalist Desmos-style theme with clean axes, dynamic grid scaling, and readable metrics.

## How it Works

The math engine is custom-built in vanilla JavaScript. It constructs a Vandermonde matrix from your data points and solves the normal equations `(XᵀX)a = Xᵀy` via Gaussian Elimination with partial pivoting, completely client-side without external dependencies.

## Usage

Simply open `index.html` in your favorite web browser. No build steps or servers are required!

### Keyboard Shortcuts
- `F` - Freehand Tool
- `L` - Line Tool
- `P` - Point Tool
- `M` - Move Tool
- `E` - Eraser Tool
- `H` - Pan Tool
- `G` - Toggle Grid
- `Space + Drag` - Pan Canvas
- `Ctrl + Z` - Undo
- `Ctrl + 0` - Reset View

## Technologies Used
- HTML5 Canvas API
- Vanilla CSS3 (Custom Properties, Flexbox, CSS Grid)
- Vanilla JavaScript (ES6)

## License
MIT
