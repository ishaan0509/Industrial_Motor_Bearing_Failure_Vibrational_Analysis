function r = analyse_window(x, fs, rpm, b)
% Stages 1-7 of the pipeline on one window of acceleration in g.
if nargin < 4, f = bearing_freqs(rpm); else, f = bearing_freqs(rpm, b); end
exk = @(v) mean((v-mean(v)).^4)/mean((v-mean(v)).^2)^2 - 3;
x = x(:) - mean(x);  n = numel(x);  df = fs/n;  fax = (0:floor(n/2))'*df;
r.rms = sqrt(mean(x.^2));  r.kurtosis = exk(x);  r.crest = max(abs(x))/r.rms;     % 1
win = 0.5 - 0.5*cos(2*pi*(0:n-1)'/(n-1));
X = fft(x.*win);  X = X(1:numel(fax));  r.raw = 2/sum(win)*abs(X);                % 2
k = fax >= 10 & fax <= 1000;
r.velocity = sqrt(2*sum(abs(9806.65*X(k)./(2*pi*fax(k))).^2)/(n*sum(win.^2)));    % ISO 20816, mm/s
zones = 'ABCD';  r.zone = zones(1 + sum(r.velocity > [1.4 2.8 4.5]));
edges = linspace(min(500, fs/24), 0.95*fs/2, 5);  best = -inf;                    % 3, 4
for i = 1:4
    yi = butter2_bandpass(x, fs, edges(i:i+1));  r.bands(i) = exk(yi);
    if r.bands(i) > best, best = r.bands(i);  y = yi;  r.band = edges(i:i+1); end
end
Y = fft(y);  h = zeros(n,1);  h([1 n/2+1]) = 1;  h(2:n/2) = 2;                    % 5 Hilbert
env = abs(ifft(Y.*h));  env = env - mean(env);
E = fft(env.*win);  m = 2/sum(win)*abs(E(1:numel(fax)));                          % 6
r.f = fax;  r.env = env;  r.env_spec = m;  names = {'BPFO','BPFI','BSF','FTF'};  r.score = -1;
for i = 1:4
    t = f.(names{i});  tol = max(1.5*df, 0.02*t);  d = abs(fax - t);
    ring = m(d > tol & d <= tol + 12*df & fax > 1.5*df);
    v = max(m(d <= tol))/(median(ring) + 1e-12);                                  % 7 Rf
    r.rf.(names{i}) = v;
    if v > r.score, r.score = v;  r.fault = names{i}; end
end
s = r.score;
if s <= 3, p = 20*(s/3)^2; else, p = 20 + 25*min(log10(s/3), 1) + 12*min(max(r.kurtosis/6, 0), 1); end
r.hi = 100 - p - 45*min(max((r.velocity - 1.4)/3.1, 0), 1);
if r.zone == 'D', r.hi = min(r.hi, 39); end
r.hi = min(max(r.hi, 0), 100);
end
