<Frame name="Wedding invitation" w={480} h={672} flex="col" p={20} bg="#FAF7F2">
  <Frame name="Stationery border" w="fill" h="fill" flex="col" p={24} gap={14} bg="#FAF7F2" stroke="#8A9A86" strokeWidth={1.5}>
    <Frame name="Main ⇄" w="fill" h="fill" flex="col" gap={14} items="center">
      <Rectangle name="Couple photo?" w="fill" h="fill" roundedTL={180} roundedTR={180} roundedBL={10} roundedBR={10} fills={[linearGradient([['#D9E2D5', 0], ['#EFE3D0', 0.55], ['#C9ABA0', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
      <Frame name="Couple block" w="fill" h="hug" flex="col" gap={6} items="center" justify="center">
        <Text name="Kicker?" w="fill" textAlign="center" size={12} font="Lora" weight={600} letterSpacing="14%" color="#6E5238">TOGETHER WITH THEIR FAMILIES</Text>
        <Text name="Couple names" w="fill" textAlign="center" size={38} font="Playfair Display" weight={600} lineHeight="106%" color="#1E3329">Claire &amp; Daniel</Text>
        <Text name="Invitation line?" w="fill" textAlign="center" size={14} font="Playfair Display" weight={400} italic color="#6E5238">invite you to celebrate their marriage</Text>
      </Frame>
    </Frame>
    <Rectangle name="Ornament rule?" w="fill" h={1} bg="#C4B6A4" />
    <Frame name="Ceremony details" w="fill" h="hug" flex="col" gap={5} items="center">
      <Text name="Date and time" w="fill" textAlign="center" size={16} font="Playfair Display" weight={700} color="#1E3329">Saturday, September 19 · 4:00 pm</Text>
      <Text name="Venue" w="fill" textAlign="center" size={13} font="Lora" weight={500} color="#1E3329">Cedar Creek Conservatory · 902 River Road, Eugene</Text>
      <Text name="RSVP" w="fill" textAlign="center" size={12} font="Lora" weight={600} color="#6E5238">Kindly reply by August 15 at claireanddaniel.example</Text>
      <Text name="Reception note?" w="fill" textAlign="center" size={12} font="Lora" weight={400} italic color="#6E5238">Dinner and dancing to follow under the glasshouse</Text>
    </Frame>
  </Frame>
</Frame>
