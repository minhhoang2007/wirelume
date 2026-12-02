// Non-blocking (<=): all three registers update together at the clock edge,
// so this is a 3-stage shift register. Compare the Circuit tab with shift_blocking.v.
module shift_nonblocking (
    input      clk,
    input      d,
    output reg q
);
    reg r1, r2;
    always @(posedge clk) begin
        r1 <= d;
        r2 <= r1;
        q  <= r2;
    end
endmodule
