// Blocking (=): each line sees the value written by the line above in the same
// clock edge, so d falls straight through to q. The circuit collapses to ONE flip-flop.
module shift_blocking (
    input      clk,
    input      d,
    output reg q
);
    reg r1, r2;
    always @(posedge clk) begin
        r1 = d;
        r2 = r1;
        q  = r2;
    end
endmodule
