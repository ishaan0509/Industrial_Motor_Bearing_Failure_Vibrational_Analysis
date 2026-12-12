function x = synth_motor(n, fs, rpm, fault, severity, noise)
% Synthetic vibration in g: shaft hum + mains hum + defect impacts ringing a 3.2 kHz resonance + noise.
t = (0:n-1)'/fs;  f = bearing_freqs(rpm);
x = 0.012*sin(2*pi*f.fr*t) + 0.008*sin(4*pi*f.fr*t + 0.7) + 0.015*sin(2*pi*100*t) + noise*randn(n,1);
if isempty(fault), return, end
hits = ((1:floor(t(end)*f.(fault)))' + 0.01*randn(floor(t(end)*f.(fault)), 1))/f.(fault);
switch fault
    case 'BPFI', a = 0.55 + 0.45*cos(2*pi*f.fr*hits);     % defect moves through the load zone
    case 'BSF',  a = 0.6 + 0.4*cos(2*pi*f.FTF*hits);
    otherwise,   a = ones(size(hits));
end
p = zeros(n,1);  i = min(n, max(1, round(hits*fs) + 1));
for q = 1:numel(i), p(i(q)) = p(i(q)) + a(q)*(1 + 0.1*randn); end
h = (0:round(0.012*fs)-1)'/fs;
x = x + severity*filter(exp(-900*h).*sin(2*pi*3200*h), 1, p);
end
