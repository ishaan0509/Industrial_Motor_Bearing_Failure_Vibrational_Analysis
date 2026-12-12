function y = butter2_bandpass(x, fs, band)
% Zero-phase 2nd-order Butterworth band-pass as two biquads. Base MATLAB only (no toolbox).
K = 2*fs;  w = K*tan(pi*band/fs);  bw = w(2)-w(1);
p = bw/2*exp(1i*3*pi/4);  r = sqrt(p^2 - w(1)*w(2));
z = (K + [p+r, p-r])./(K - [p+r, p-r]);
A = [ones(2,1), -2*real(z(:)), abs(z(:)).^2];  B = [1 0 -1; 1 0 -1];
e = exp(-1i*2*atan(sqrt(w(1)*w(2))/K)*(0:2)).';
B(1,:) = B(1,:)/abs(prod((B*e)./(A*e)));
x = x(:);  n = numel(x);  np = 15;
v = [2*x(1)-x(np+1:-1:2); x; 2*x(n)-x(n-1:-1:n-np)];
for pass = 1:2
    level = v(1);
    for s = 1:2                              % start each section in steady state
        dc = sum(B(s,:))/sum(A(s,:));  o = level*dc;
        z2 = B(s,3)*level - A(s,3)*o;  z1 = B(s,2)*level - A(s,2)*o + z2;
        v = filter(B(s,:), A(s,:), v, [z1; z2]);  level = o;
    end
    v = flipud(v);
end
y = v(np+1:np+n);
end
