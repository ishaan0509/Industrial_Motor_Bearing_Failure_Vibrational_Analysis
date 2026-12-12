function f = bearing_freqs(rpm, b)
% Defect frequencies in Hz. Default bearing: SKF 6205-2RS (CWRU drive end).
if nargin < 2, b = struct('n', 9, 'd', 7.94, 'D', 39.04, 'angle', 0); end
fr = rpm/60;  g = b.d/b.D*cosd(b.angle);
f = struct('fr', fr, 'BPFO', b.n/2*fr*(1-g), 'BPFI', b.n/2*fr*(1+g), ...
           'BSF', b.D/(2*b.d)*fr*(1-g^2), 'FTF', fr/2*(1-g));
end
