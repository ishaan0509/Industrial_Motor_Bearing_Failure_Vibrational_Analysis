<div align="center">

# Motor Bearing Monitor

**Early detection of industrial motor bearing failure using vibration analysis**

Team FGPA | OVERCLOCK 2027 | Domain 3, Problem Statement 03

[![Live demo](https://img.shields.io/badge/Live_demo-open-e76624)](https://fgpa-bearing-monitor.vercel.app)
[![License: MIT](https://img.shields.io/badge/License-MIT-338ced)](LICENSE)
![Python](https://img.shields.io/badge/Python-NumPy_%2B_SciPy-00a888)
![MATLAB](https://img.shields.io/badge/MATLAB-base_only-f18a59)

**[Open the live 3D simulation](https://fgpa-bearing-monitor.vercel.app)**

![A bearing is cracked in the 3D motor, the monitor names the fault, and the relay stops the motor](docs/images/demo.gif)

</div>

## Contents

1. [The problem](#1-the-problem)
2. [Our solution](#2-our-solution)
3. [How it works, step by step](#3-how-it-works-step-by-step)
4. [The live 3D simulation](#4-the-live-3d-simulation)
5. [Results](#5-results)
6. [Hardware and cost](#6-hardware-and-cost)
7. [Known limits](#7-known-limits)
8. [Run it yourself](#8-run-it-yourself)
9. [Project structure](#9-project-structure)
10. [Data, references and licence](#10-data-references-and-licence)

## 1. The problem

Bearing faults cause about 41 to 44% of industrial induction motor failures (EPRI and IEEE-IAS surveys). A small crack in a bearing makes a tiny, sharp knock each time a ball rolls over it. Those knocks are buried under normal motor vibration, so a standard check sees nothing until the damage is serious.

| Today's option | Why it falls short |
|---|---|
| Handheld checks | Done rarely, so fast damage is missed between rounds |
| Simple vibration-level sensors | The overall level rises only in the late stage |
| Industrial online monitors | About ₹50,000 to ₹1,00,000 or more per motor |

## 2. Our solution

A low-cost node sits on the motor, listens to its vibration and does all the analysis on the device. It names the damaged part, gives a Health Index from 0 to 100, and can stop the motor when damage is critical.

```mermaid
flowchart LR
  A["Motor bearing"] --> B["MEMS vibration sensor<br/>IIS3DWB"]
  B --> C["Edge processor<br/>8-stage analysis"]
  C --> D["Status LED"]
  C --> E["Trip relay"]
  C --> F["Gateway<br/>20 to 30 motors"]
  F --> G["Fleet dashboard"]
```

This repository holds the working simulation of that node in three matching forms: a website, Python and MATLAB. The physical node has not been built yet.

## 3. How it works, step by step

```mermaid
flowchart LR
  S1["1. Acquire<br/>and centre"] --> S2["2. Raw FFT +<br/>ISO velocity"] --> S3["3. Pick the<br/>ringing band"] --> S4["4. Band-pass"]
  S4 --> S5["5. Envelope<br/>(Hilbert)"] --> S6["6. Match bearing<br/>frequencies"] --> S7["7. Fault ratio +<br/>Health Index"] --> S8["8. 3-of-5 vote,<br/>alert or trip"]
```

| Stage | What happens |
|---|---|
| 1. Acquire | Take 4,096 samples at 12 kHz (341 ms), remove the mean, log RMS, kurtosis and crest factor |
| 2. Raw FFT | Hann window and FFT, then vibration velocity from 10 to 1,000 Hz for the ISO 20816-3 zone |
| 3. Pick a band | Split the spectrum into 4 bands and keep the one with the sharpest impacts (highest excess kurtosis) |
| 4. Band-pass | 2nd-order Butterworth, run forward and backward so impacts do not shift in time |
| 5. Envelope | Hilbert transform, which turns each ringing impact into one clean pulse |
| 6. Match | FFT of the envelope, read at the four bearing fault frequencies |
| 7. Score | Compare the peak with the local noise, then combine into the Health Index |
| 8. Decide | Raise an alert only when the same fault appears in 3 of the last 5 windows |

### The key formulas

Each damaged part knocks at its own rate, set only by bearing geometry and shaft speed. Here $n$ is the number of balls, $d$ the ball diameter, $D$ the pitch diameter, $\phi$ the contact angle and $f_r$ the shaft speed in Hz.

$$BPFO = \frac{n}{2} f_r \left(1 - \frac{d}{D}\cos\phi\right) \qquad BPFI = \frac{n}{2} f_r \left(1 + \frac{d}{D}\cos\phi\right)$$

$$BSF = \frac{D}{2d} f_r \left(1 - \left(\frac{d}{D}\cos\phi\right)^2\right) \qquad FTF = \frac{f_r}{2}\left(1 - \frac{d}{D}\cos\phi\right)$$

The envelope and the fault ratio are

$$A[n] = \sqrt{y^2[n] + \mathcal{H}\lbrace y[n]\rbrace^2} \qquad R_f = \frac{M_f}{P_N + \varepsilon}$$

where $M_f$ is the envelope peak at the fault frequency and $P_N$ is the median noise around it.

For the SKF 6205 bearing at 1,797 rpm:

| Part | Outer race (BPFO) | Inner race (BPFI) | Ball (BSF) | Cage (FTF) |
|---|---|---|---|---|
| Frequency | 107.4 Hz | 162.2 Hz | 70.6 Hz | 11.9 Hz |

### Health Index

| State | Health Index | Action |
|---|---|---|
| Normal | 80 to 100 | None |
| Watch | 60 to 79 | Check again soon |
| Warning | 40 to 59 | Schedule a bearing change |
| Critical | Below 40, or ISO Zone D | Stop the motor |

## 4. The live 3D simulation

**https://fgpa-bearing-monitor.vercel.app** needs no login or install. All the signal processing runs in your browser.

![The 3D motor with a cracked outer race and the live diagnosis](docs/images/live_motor.png)

Things to try:

- **Crack it.** Click the outer race, inner race or a ball. Each flash is one impact.
- **Push it to failure.** Drag Damage to 100% and watch the relay stop the motor.
- **Use real data.** Switch to "Real recording" to run actual test-rig recordings.
- **Listen.** Compare the raw signal with the filtered one.
- **Test the monitor.** "Hide a fault from the monitor" sets a random hidden fault and shows whether the monitor found it.

**The virtual hardware node** shows the sensor, processor, LED, relay and the data packet it would send.

![Virtual node](docs/images/virtual_node.png)

**Every stage is plotted live.** This is a real recording with an outer race defect. The raw FFT on the left shows little at the fault frequency, and the envelope spectrum on the right makes it obvious.

![Live signal processing stages](docs/images/signal_pipeline.png)

**The fleet page** runs the same analysis on 24 simulated motors and compares costs.

![Fleet page](docs/images/fleet.png)

## 5. Results

Tested on 40 real recordings (1,146 windows) from Case Western Reserve University, plus a real NASA run-to-failure test. An alert needs $R_f \ge 3.5$ in 3 of 5 windows.

| Question | Result |
|---|---|
| False alerts on the healthy motor | **0 of 85** checks |
| Race-damage sets caught in at least 99% of checks | **5 of 6** |
| Warning before the NASA bearing failed | **2.9 days** |
| ISO velocity on a motor with a 0.007″ outer race defect | 0.17 mm/s, Zone A: a standard check passes it |
| Same decision with 16-bit fixed-point buffers | 99.9% |

### Raw FFT against envelope spectrum

The healthy motor already has a raw FFT line near the inner race frequency, so a raw FFT alone can mislead. The envelope spectrum separates healthy from damaged.

![Raw FFT and envelope spectra for healthy, outer race and inner race](docs/images/1_raw_vs_envelope.png)

### Detection by fault type and size

![Alert rate for each recording set](docs/images/5_severity.png)

### A real bearing, run until it failed

The monitor raised a lasting alert on day 4.0, and the bearing failed on day 6.8. A simple vibration-level alarm set 50% above normal came 22 hours after ours.

![Health Index of a NASA bearing until failure](docs/images/6_nasa_run_to_failure.png)

### Noise

White noise was added to real fault recordings. The faults are still named at 0 dB, where the noise is as strong as the vibration itself.

![Detection against noise level](docs/images/3_noise.png)

### Why 3 of 5 windows

One window at a time gives 9.9% false alerts at a cutoff of 3.5. Asking 3 of 5 windows to agree brings that to zero.

![Detection and false alarms against cutoff](docs/images/4_thresholds.png)

### Simulated run to failure

This trend is synthetic. The Health Index reacts at 46% of bearing life, while ISO velocity reaches Zone C at 89%.

![Simulated Health Index and ISO velocity](docs/images/2_health_trend.png)

### MATLAB cross-check

The same pipeline in base MATLAB finds the same faults in the same recordings.

![MATLAB result](docs/images/matlab_result.png)

### Sensor choice

The same real recordings, limited to what each sensor could capture. The numbers are how often the right fault was named.

| Sensor | Output rate | Outer 0.007″ | Inner 0.007″ | Inner 0.014″ | Outer 0.021″ |
|---|---|---|---|---|---|
| **IIS3DWB** | 26.7 kHz | 99% | 100% | 97% | 100% |
| ADXL345 | 3.2 kHz | 25% | 60% | 0% | 100% |
| MPU6050 | 1 kHz | 0% | 0% | 0% | 0% |

## 6. Hardware and cost

Planned parts for one motor. This is a prototype estimate.

| Part | Choice | Est. ₹ |
|---|---|---|
| Vibration sensor | IIS3DWB, 3-axis SPI MEMS | 2,200 |
| Edge processor | STM32H7 (or ESP32-S3) | 1,400 |
| Temperature | DS18B20 on the bearing housing | 250 |
| Power | 24 V DC to 3.3 V, isolated | 650 |
| Communication | RS-485 / Wi-Fi / LoRa | 350 |
| Alert output | RGB LED and dry-contact relay | 200 |
| Board and storage | PCB, flash buffer, passives | 650 |
| Enclosure and mount | IP65 box, stud or epoxy mount | 800 |
| **Total** | | **about 6,500** |

- **Data:** about 0.7 KB per minute per motor, against 9,600 KB for raw 3-axis data.
- **Speed:** an estimated 8 ms per 341 ms window on an STM32H7. This comes from an operation count and has not been measured on a board.

## 7. Known limits

- **Ball faults are never correctly named** on the real recordings, and the 0.014″ outer race set is missed. This dataset has known difficult recordings (Smith and Randall, 2015).
- **The healthy test data comes from one motor** at four loads.
- **The NASA run had brief early "Watch" blips** in 13 of its first 504 readings, and "Critical" came only 20 minutes before the end.
- **ISO 20816-3 covers machines above 15 kW.** For smaller motors we use its limits as a guide.
- **The 3D motor, fleet, variable-speed and start-up tests are simulated.**

## 8. Run it yourself

**Website**

```bash
python3 -m http.server 8123 --directory site
```

Then open http://localhost:8123.

**Python** (downloads the recordings on first run)

```bash
cd python
pip install -r requirements.txt
python run_all.py
```

Or open the [notebook](python/bearing_demo.ipynb), which runs on its own:
[![Open in Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/ishaan0509/Industrial_Motor_Bearing_Failure_Vibrational_Analysis/blob/main/python/bearing_demo.ipynb)

**MATLAB**: open `matlab/main_bearing_demo.m` and press Run. No toolboxes are needed.

**Check that the website maths matches Python**

```bash
cd site/js && node test.mjs
```

**NASA trend**: download `IMS.zip` from the [NASA page](https://data.nasa.gov/dataset/ims-bearings), extract `2nd_test`, then run this after `run_all.py`:

```bash
cd python && python ims.py /path/to/2nd_test
```

## 9. Project structure

```text
site/      Website: plain HTML, CSS and JavaScript, with no build step
python/    Reference pipeline, all simulations, notebook and results
matlab/    The same pipeline in base MATLAB, with four recordings
slides/    Editable Slides 5, 8 and 9
docs/      Images used in this README
```

| File | What it does |
|---|---|
| [python/bearing_dsp.py](python/bearing_dsp.py) | The 8-stage pipeline |
| [python/synth.py](python/synth.py) | Synthetic motor vibration |
| [python/run_all.py](python/run_all.py) | Every simulation and graph |
| [python/ims.py](python/ims.py) | The NASA run-to-failure test |
| [site/js/dsp.js](site/js/dsp.js) | The pipeline in the browser |
| [site/js/motor3d.js](site/js/motor3d.js) | The 3D motor |
| [matlab/analyse_window.m](matlab/analyse_window.m) | The pipeline in MATLAB |

## 10. Data, references and licence

**Data**

- [Case Western Reserve University Bearing Data Center](https://engineering.case.edu/bearingdatacenter). Healthy files 97 to 100 are sampled at 48 kHz, so they are resampled to 12 kHz here.
- [NASA IMS Bearings](https://data.nasa.gov/dataset/ims-bearings), University of Cincinnati.

**References**

- R. B. Randall and J. Antoni, "Rolling element bearing diagnostics: A tutorial," *Mechanical Systems and Signal Processing*, 25(2), 485-520, 2011. [doi](https://doi.org/10.1016/j.ymssp.2010.07.017)
- W. A. Smith and R. B. Randall, "Rolling element bearing diagnostics using the Case Western Reserve University data: A benchmark study," *Mechanical Systems and Signal Processing*, 64-65, 100-131, 2015. [doi](https://doi.org/10.1016/j.ymssp.2015.04.021)
- [ISO 20816-3:2022](https://www.iso.org/standard/78311.html), Mechanical vibration.
- [IIS3DWB datasheet](https://www.st.com/resource/en/datasheet/iis3dwb.pdf), STMicroelectronics.

**Licence**

The code is under the [MIT License](LICENSE). The recordings belong to their original providers and are not covered by it. [three.js](site/js/vendor/three.LICENSE) is included under its own MIT licence.

**Team FGPA:** Arya Suryavanshi, Soumil Chawan, Ishaan Vaidya, Akshat Deshmukh
