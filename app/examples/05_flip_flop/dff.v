// D flip-flop with asynchronous reset. q only changes on the rising edge of clk
// (or immediately when rst goes high). Watch the Waveform tab.
module dff (
    input      clk,
    input      rst,
    input      d,
    output reg q
);
    always @(posedge clk or posedge rst) begin
        if (rst) q <= 1'b0;
        else     q <= d;
    end
endmodule
