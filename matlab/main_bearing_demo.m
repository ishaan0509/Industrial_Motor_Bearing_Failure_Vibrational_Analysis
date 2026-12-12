% OVERCLOCK 2027, PS-03, team FGPA: bearing fault detection from vibration.
% Press Run. Needs base MATLAB only. Downloads 4 public CWRU recordings on first use.
clear; close all; rng(1); here = fileparts(mfilename('fullpath')); if isempty(here), here = pwd; end
fs = 12000;  N = 4096;

disp('--- 1. Synthetic signals (impulse train + resonance + noise)')
S = {'Healthy', [], 0; 'Outer race', 'BPFO', .35; 'Inner race', 'BPFI', .5; 'Ball', 'BSF', .5};
for i = 1:4
    r = analyse_window(synth_motor(N, fs, 1797, S{i,2}, S{i,3}, .05), fs, 1797);
    fprintf('%-11s Rf %6.1f at %s   Health Index %3.0f   ISO zone %s\n', S{i,1}, r.score, r.fault, r.hi, r.zone);
end

disp('--- 2. Real CWRU recordings, alert = same fault in 3 of the last 5 windows')
C = {'Healthy', 97, 1797; 'Outer 0.007"', 130, 1797; 'Inner 0.007"', 105, 1797; 'Inner 0.021"', 209, 1797};
fig = figure('Color', 'w', 'Position', [60 60 1300 650]);
if exist('theme', 'file') || exist('theme', 'builtin'), try theme(fig, 'light'); catch, end, end
for i = 1:4
    file = fullfile(here, sprintf('%d.mat', C{i,2}));
    if ~isfile(file), websave(file, sprintf('https://engineering.case.edu/sites/default/files/%d.mat', C{i,2})); end
    m = load(file);  x = m.(sprintf('X%03d_DE_time', C{i,2}));
    if C{i,2} == 97                          % healthy file is 48 kHz: low-pass, keep every 4th sample
        k = (-60:60)';  h = sin(pi*k/4)./(pi*k);  h(61) = 1/4;  h = h.*(0.5 + 0.5*cos(pi*k/61));
        x = conv(x, h/sum(h), 'same');  x = x(1:4:end);
    end
    W = floor(numel(x)/N);  clear R
    for w = 1:W, R(w) = analyse_window(x((w-1)*N+1:w*N), fs, C{i,3}); end %#ok<SAGROW>
    alerts = 0;
    for w = 5:W
        last = R(w-4:w);  hit = last([last.score] >= 3.5);
        if ~isempty(hit), [~, ~, id] = unique({hit.fault});  alerts = alerts + (max(accumarray(id(:), 1)) >= 3); end
    end
    fprintf('%-13s median Rf %6.1f   Health Index %3.0f   velocity %.2f mm/s   alerts %d/%d\n', ...
        C{i,1}, median([R.score]), median([R.hi]), median([R.velocity]), alerts, W-4);
    r = analyse_window(x(1:4*N), fs, C{i,3});  q = r.f <= 500;  f = bearing_freqs(C{i,3});
    subplot(2, 4, i);   plot(r.f(q), 1e3*r.raw(q), 'Color', [.15 .49 .88]);  title([C{i,1} ' raw FFT']);  ylabel('mg');  grid on
    subplot(2, 4, i+4); plot(r.f(q), 1e3*r.env_spec(q), 'Color', [.9 .4 .14]);  title([C{i,1} ' envelope']);  xlabel('Hz');  ylabel('mg');  grid on
    xline(f.BPFO, '--', 'BPFO');  xline(f.BPFI, '--', 'BPFI');
end
exportgraphics(fig, fullfile(here, 'matlab_result.png'), 'Resolution', 150);

disp('--- 3. Noise test on the real outer-race fault')
m = load(fullfile(here, '130.mat'));  x = m.X130_DE_time;  W = floor(numel(x)/N);
for snr = [10 5 0 -5 -10]
    ok = 0;
    for w = 1:W
        s = x((w-1)*N+1:w*N);  r = analyse_window(s + std(s)*10^(-snr/20)*randn(N,1), fs, 1797);
        ok = ok + (r.score >= 3.5 && strcmp(r.fault, 'BPFO'));
    end
    fprintf('SNR %4d dB: outer race named in %3.0f%% of single windows\n', snr, 100*ok/W);
end
