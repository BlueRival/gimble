## Functions by CRM {#support}

`client` is one customer's connection to a CRM. The rows are the functions you can call on it, such as `client.contacts.create`. [The client page](/oss/gimble/client) shows how to use one.

- **Yes** means the function does everything gimble defines for it.
- **Partly** means the function works, and another CRM can do more with it. The numbers lead to the explanation under the table.
- **No** means a call returns the error `unsupported`.

<!-- table -->
<div class="gimble-support">
<table>
<thead><tr><th scope="col">Function</th><th scope="col"><a href="#salesforce">Salesforce</a></th><th scope="col"><a href="#hubspot">HubSpot</a></th><th scope="col"><a href="#pipedrive">Pipedrive</a></th><th scope="col"><a href="#zoho-crm">Zoho CRM</a></th><th scope="col"><a href="#dynamics-365">Dynamics 365 Sales</a></th><th scope="col"><a href="#freshsales">Freshsales</a></th></tr></thead>
<tbody>
<tr class="gimble-object"><th scope="rowgroup" colspan="7"><span>Companies <code>client.companies</code></span></th></tr>
<tr><th scope="row"><code>list</code>, <code>all</code></th><td class="gimble-part">Partly <a href="#note-1">1</a></td><td class="gimble-part">Partly <a href="#note-12">12</a></td><td class="gimble-part">Partly <a href="#note-23">23</a></td><td class="gimble-part">Partly <a href="#note-38">38</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-63">63</a></td></tr>
<tr><th scope="row"><code>get</code></th><td class="gimble-part">Partly <a href="#note-1">1</a></td><td class="gimble-part">Partly <a href="#note-12">12</a></td><td class="gimble-part">Partly <a href="#note-23">23</a></td><td class="gimble-part">Partly <a href="#note-38">38</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-63">63</a></td></tr>
<tr><th scope="row"><code>search</code></th><td class="gimble-part">Partly <a href="#note-1">1</a></td><td class="gimble-part">Partly <a href="#note-12">12</a></td><td class="gimble-part">Partly <a href="#note-23">23</a></td><td class="gimble-part">Partly <a href="#note-38">38</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-63">63</a></td></tr>
<tr><th scope="row"><code>create</code></th><td class="gimble-part">Partly <a href="#note-1">1</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-23">23</a></td><td class="gimble-part">Partly <a href="#note-38">38</a></td><td class="gimble-part">Partly <a href="#note-50">50</a></td><td class="gimble-part">Partly <a href="#note-63">63</a></td></tr>
<tr><th scope="row"><code>update</code></th><td class="gimble-part">Partly <a href="#note-1">1</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-23">23</a></td><td class="gimble-part">Partly <a href="#note-38">38</a></td><td class="gimble-part">Partly <a href="#note-50">50</a></td><td class="gimble-part">Partly <a href="#note-63">63</a></td></tr>
<tr><th scope="row"><code>delete</code></th><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td></tr>
<tr><th scope="row"><code>listDeleted</code></th><td class="gimble-part">Partly <a href="#note-10">10</a></td><td class="gimble-yes">Yes</td><td class="gimble-no">No</td><td class="gimble-part">Partly <a href="#note-46">46</a></td><td class="gimble-no">No</td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>server.watch</code></th><td class="gimble-no">No</td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-32">32</a></td><td class="gimble-part">Partly <a href="#note-47">47</a></td><td class="gimble-part">Partly <a href="#note-60">60</a></td><td class="gimble-part">Partly <a href="#note-70">70</a></td></tr>
</tbody>
<tbody>
<tr class="gimble-object"><th scope="rowgroup" colspan="7"><span>Contacts <code>client.contacts</code></span></th></tr>
<tr><th scope="row"><code>list</code>, <code>all</code></th><td class="gimble-part">Partly <a href="#note-2">2</a></td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-39">39</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-64">64</a></td></tr>
<tr><th scope="row"><code>get</code></th><td class="gimble-part">Partly <a href="#note-2">2</a></td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-39">39</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-64">64</a></td></tr>
<tr><th scope="row"><code>search</code></th><td class="gimble-part">Partly <a href="#note-2">2</a></td><td class="gimble-part">Partly <a href="#note-13">13</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-39">39</a></td><td class="gimble-part">Partly <a href="#note-51">51</a></td><td class="gimble-part">Partly <a href="#note-64">64</a></td></tr>
<tr><th scope="row"><code>create</code></th><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-24">24</a></td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-64">64</a></td></tr>
<tr><th scope="row"><code>update</code></th><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-24">24</a></td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-64">64</a></td></tr>
<tr><th scope="row"><code>delete</code></th><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td></tr>
<tr><th scope="row"><code>listDeleted</code></th><td class="gimble-part">Partly <a href="#note-10">10</a></td><td class="gimble-yes">Yes</td><td class="gimble-no">No</td><td class="gimble-part">Partly <a href="#note-46">46</a></td><td class="gimble-no">No</td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>server.watch</code></th><td class="gimble-no">No</td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-32">32</a></td><td class="gimble-part">Partly <a href="#note-47">47</a></td><td class="gimble-part">Partly <a href="#note-60">60</a></td><td class="gimble-part">Partly <a href="#note-70">70</a></td></tr>
</tbody>
<tbody>
<tr class="gimble-object"><th scope="rowgroup" colspan="7"><span>Leads <code>client.leads</code></span></th></tr>
<tr><th scope="row"><code>list</code>, <code>all</code></th><td class="gimble-part">Partly <a href="#note-3">3</a></td><td class="gimble-part">Partly <a href="#note-14">14</a></td><td class="gimble-part">Partly <a href="#note-25">25</a></td><td class="gimble-part">Partly <a href="#note-40">40</a></td><td class="gimble-part">Partly <a href="#note-52">52</a></td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>get</code></th><td class="gimble-part">Partly <a href="#note-3">3</a></td><td class="gimble-part">Partly <a href="#note-14">14</a></td><td class="gimble-part">Partly <a href="#note-25">25</a></td><td class="gimble-part">Partly <a href="#note-40">40</a></td><td class="gimble-part">Partly <a href="#note-52">52</a></td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>search</code></th><td class="gimble-part">Partly <a href="#note-3">3</a></td><td class="gimble-part">Partly <a href="#note-14">14</a></td><td class="gimble-part">Partly <a href="#note-25">25</a></td><td class="gimble-part">Partly <a href="#note-40">40</a></td><td class="gimble-part">Partly <a href="#note-52">52</a></td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>create</code></th><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-14">14</a></td><td class="gimble-part">Partly <a href="#note-25">25</a></td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>update</code></th><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-14">14</a></td><td class="gimble-part">Partly <a href="#note-25">25</a></td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>delete</code></th><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>listDeleted</code></th><td class="gimble-part">Partly <a href="#note-10">10</a></td><td class="gimble-yes">Yes</td><td class="gimble-no">No</td><td class="gimble-part">Partly <a href="#note-46">46</a></td><td class="gimble-no">No</td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>convert</code></th><td class="gimble-yes">Yes</td><td class="gimble-no">No</td><td class="gimble-part">Partly <a href="#note-25">25</a></td><td class="gimble-part">Partly <a href="#note-40">40</a></td><td class="gimble-yes">Yes</td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>server.watch</code></th><td class="gimble-no">No</td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-33">33</a></td><td class="gimble-part">Partly <a href="#note-47">47</a></td><td class="gimble-part">Partly <a href="#note-60">60</a></td><td class="gimble-no">No</td></tr>
</tbody>
<tbody>
<tr class="gimble-object"><th scope="rowgroup" colspan="7"><span>Deals <code>client.deals</code></span></th></tr>
<tr><th scope="row"><code>list</code>, <code>all</code></th><td class="gimble-part">Partly <a href="#note-4">4</a></td><td class="gimble-part">Partly <a href="#note-15">15</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-41">41</a></td><td class="gimble-part">Partly <a href="#note-53">53</a></td><td class="gimble-part">Partly <a href="#note-65">65</a></td></tr>
<tr><th scope="row"><code>get</code></th><td class="gimble-part">Partly <a href="#note-4">4</a></td><td class="gimble-part">Partly <a href="#note-15">15</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-41">41</a></td><td class="gimble-part">Partly <a href="#note-53">53</a></td><td class="gimble-part">Partly <a href="#note-65">65</a></td></tr>
<tr><th scope="row"><code>search</code></th><td class="gimble-part">Partly <a href="#note-4">4</a></td><td class="gimble-part">Partly <a href="#note-15">15</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-41">41</a></td><td class="gimble-part">Partly <a href="#note-53">53</a></td><td class="gimble-part">Partly <a href="#note-65">65</a></td></tr>
<tr><th scope="row"><code>create</code></th><td class="gimble-part">Partly <a href="#note-4">4</a></td><td class="gimble-part">Partly <a href="#note-15">15</a></td><td class="gimble-part">Partly <a href="#note-26">26</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-53">53</a></td><td class="gimble-yes">Yes</td></tr>
<tr><th scope="row"><code>update</code></th><td class="gimble-part">Partly <a href="#note-4">4</a></td><td class="gimble-part">Partly <a href="#note-15">15</a></td><td class="gimble-part">Partly <a href="#note-26">26</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-53">53</a></td><td class="gimble-yes">Yes</td></tr>
<tr><th scope="row"><code>delete</code></th><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td></tr>
<tr><th scope="row"><code>listDeleted</code></th><td class="gimble-part">Partly <a href="#note-10">10</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-35">35</a></td><td class="gimble-part">Partly <a href="#note-46">46</a></td><td class="gimble-no">No</td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>server.watch</code></th><td class="gimble-no">No</td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-32">32</a></td><td class="gimble-part">Partly <a href="#note-47">47</a></td><td class="gimble-part">Partly <a href="#note-60">60</a></td><td class="gimble-part">Partly <a href="#note-70">70</a></td></tr>
</tbody>
<tbody>
<tr class="gimble-object"><th scope="rowgroup" colspan="7"><span>Pipelines <code>client.pipelines</code></span></th></tr>
<tr><th scope="row"><code>list</code>, <code>all</code></th><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td></tr>
<tr><th scope="row"><code>get</code></th><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td></tr>
<tr><th scope="row"><code>server.watch</code></th><td class="gimble-no">No</td><td class="gimble-no">No</td><td class="gimble-yes">Yes</td><td class="gimble-no">No</td><td class="gimble-no">No</td><td class="gimble-no">No</td></tr>
</tbody>
<tbody>
<tr class="gimble-object"><th scope="rowgroup" colspan="7"><span>Tasks <code>client.tasks</code></span></th></tr>
<tr><th scope="row"><code>list</code>, <code>all</code></th><td class="gimble-part">Partly <a href="#note-5">5</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-27">27</a></td><td class="gimble-part">Partly <a href="#note-42">42</a></td><td class="gimble-part">Partly <a href="#note-54">54</a></td><td class="gimble-part">Partly <a href="#note-66">66</a> <a href="#note-72">72</a></td></tr>
<tr><th scope="row"><code>get</code></th><td class="gimble-part">Partly <a href="#note-5">5</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-27">27</a></td><td class="gimble-part">Partly <a href="#note-42">42</a></td><td class="gimble-part">Partly <a href="#note-54">54</a></td><td class="gimble-part">Partly <a href="#note-66">66</a> <a href="#note-72">72</a></td></tr>
<tr><th scope="row"><code>create</code></th><td class="gimble-part">Partly <a href="#note-5">5</a></td><td class="gimble-part">Partly <a href="#note-16">16</a></td><td class="gimble-part">Partly <a href="#note-27">27</a></td><td class="gimble-part">Partly <a href="#note-42">42</a></td><td class="gimble-part">Partly <a href="#note-54">54</a></td><td class="gimble-part">Partly <a href="#note-66">66</a> <a href="#note-72">72</a></td></tr>
<tr><th scope="row"><code>update</code></th><td class="gimble-part">Partly <a href="#note-5">5</a></td><td class="gimble-part">Partly <a href="#note-16">16</a></td><td class="gimble-part">Partly <a href="#note-27">27</a></td><td class="gimble-part">Partly <a href="#note-42">42</a></td><td class="gimble-part">Partly <a href="#note-54">54</a></td><td class="gimble-part">Partly <a href="#note-66">66</a> <a href="#note-72">72</a></td></tr>
<tr><th scope="row"><code>delete</code></th><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td></tr>
<tr><th scope="row"><code>listDeleted</code></th><td class="gimble-part">Partly <a href="#note-10">10</a></td><td class="gimble-yes">Yes</td><td class="gimble-no">No</td><td class="gimble-part">Partly <a href="#note-46">46</a></td><td class="gimble-no">No</td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>server.watch</code></th><td class="gimble-no">No</td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-33">33</a></td><td class="gimble-part">Partly <a href="#note-47">47</a></td><td class="gimble-part">Partly <a href="#note-60">60</a></td><td class="gimble-no">No</td></tr>
</tbody>
<tbody>
<tr class="gimble-object"><th scope="rowgroup" colspan="7"><span>Calls <code>client.calls</code></span></th></tr>
<tr><th scope="row"><code>list</code>, <code>all</code></th><td class="gimble-part">Partly <a href="#note-6">6</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-28">28</a></td><td class="gimble-part">Partly <a href="#note-43">43</a></td><td class="gimble-part">Partly <a href="#note-55">55</a></td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>get</code></th><td class="gimble-part">Partly <a href="#note-6">6</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-28">28</a></td><td class="gimble-part">Partly <a href="#note-43">43</a></td><td class="gimble-part">Partly <a href="#note-55">55</a></td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>create</code></th><td class="gimble-part">Partly <a href="#note-6">6</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-28">28</a></td><td class="gimble-part">Partly <a href="#note-43">43</a></td><td class="gimble-part">Partly <a href="#note-55">55</a></td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>update</code></th><td class="gimble-part">Partly <a href="#note-6">6</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-28">28</a></td><td class="gimble-part">Partly <a href="#note-43">43</a></td><td class="gimble-part">Partly <a href="#note-55">55</a></td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>delete</code></th><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>listDeleted</code></th><td class="gimble-part">Partly <a href="#note-10">10</a></td><td class="gimble-yes">Yes</td><td class="gimble-no">No</td><td class="gimble-part">Partly <a href="#note-46">46</a></td><td class="gimble-no">No</td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>server.watch</code></th><td class="gimble-no">No</td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-33">33</a></td><td class="gimble-part">Partly <a href="#note-47">47</a></td><td class="gimble-part">Partly <a href="#note-60">60</a></td><td class="gimble-no">No</td></tr>
</tbody>
<tbody>
<tr class="gimble-object"><th scope="rowgroup" colspan="7"><span>Meetings <code>client.meetings</code></span></th></tr>
<tr><th scope="row"><code>list</code>, <code>all</code></th><td class="gimble-part">Partly <a href="#note-7">7</a></td><td class="gimble-part">Partly <a href="#note-17">17</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-44">44</a></td><td class="gimble-part">Partly <a href="#note-56">56</a></td><td class="gimble-part">Partly <a href="#note-67">67</a> <a href="#note-72">72</a></td></tr>
<tr><th scope="row"><code>get</code></th><td class="gimble-part">Partly <a href="#note-7">7</a></td><td class="gimble-part">Partly <a href="#note-17">17</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-44">44</a></td><td class="gimble-part">Partly <a href="#note-56">56</a></td><td class="gimble-part">Partly <a href="#note-67">67</a> <a href="#note-72">72</a></td></tr>
<tr><th scope="row"><code>create</code></th><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-17">17</a></td><td class="gimble-part">Partly <a href="#note-29">29</a></td><td class="gimble-part">Partly <a href="#note-44">44</a></td><td class="gimble-part">Partly <a href="#note-56">56</a></td><td class="gimble-part">Partly <a href="#note-67">67</a> <a href="#note-72">72</a></td></tr>
<tr><th scope="row"><code>update</code></th><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-17">17</a></td><td class="gimble-part">Partly <a href="#note-29">29</a></td><td class="gimble-part">Partly <a href="#note-44">44</a></td><td class="gimble-part">Partly <a href="#note-56">56</a></td><td class="gimble-part">Partly <a href="#note-67">67</a> <a href="#note-72">72</a></td></tr>
<tr><th scope="row"><code>delete</code></th><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td></tr>
<tr><th scope="row"><code>listDeleted</code></th><td class="gimble-part">Partly <a href="#note-10">10</a></td><td class="gimble-no">No</td><td class="gimble-no">No</td><td class="gimble-part">Partly <a href="#note-46">46</a></td><td class="gimble-no">No</td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>server.watch</code></th><td class="gimble-no">No</td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-33">33</a></td><td class="gimble-part">Partly <a href="#note-47">47</a></td><td class="gimble-part">Partly <a href="#note-60">60</a></td><td class="gimble-no">No</td></tr>
</tbody>
<tbody>
<tr class="gimble-object"><th scope="rowgroup" colspan="7"><span>Notes <code>client.notes</code></span></th></tr>
<tr><th scope="row"><code>list</code>, <code>all</code></th><td class="gimble-part">Partly <a href="#note-8">8</a></td><td class="gimble-part">Partly <a href="#note-18">18</a></td><td class="gimble-part">Partly <a href="#note-30">30</a> <a href="#note-36">36</a></td><td class="gimble-part">Partly <a href="#note-45">45</a> <a href="#note-48">48</a></td><td class="gimble-part">Partly <a href="#note-57">57</a> <a href="#note-61">61</a></td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>get</code></th><td class="gimble-part">Partly <a href="#note-8">8</a></td><td class="gimble-part">Partly <a href="#note-18">18</a></td><td class="gimble-part">Partly <a href="#note-30">30</a> <a href="#note-36">36</a></td><td class="gimble-part">Partly <a href="#note-45">45</a> <a href="#note-48">48</a></td><td class="gimble-part">Partly <a href="#note-57">57</a> <a href="#note-61">61</a></td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>create</code></th><td class="gimble-part">Partly <a href="#note-8">8</a></td><td class="gimble-part">Partly <a href="#note-18">18</a></td><td class="gimble-part">Partly <a href="#note-30">30</a> <a href="#note-36">36</a></td><td class="gimble-part">Partly <a href="#note-45">45</a> <a href="#note-48">48</a></td><td class="gimble-part">Partly <a href="#note-57">57</a> <a href="#note-61">61</a></td><td class="gimble-part">Partly <a href="#note-68">68</a> <a href="#note-72">72</a></td></tr>
<tr><th scope="row"><code>update</code></th><td class="gimble-part">Partly <a href="#note-8">8</a></td><td class="gimble-part">Partly <a href="#note-18">18</a></td><td class="gimble-part">Partly <a href="#note-30">30</a> <a href="#note-36">36</a></td><td class="gimble-part">Partly <a href="#note-45">45</a> <a href="#note-48">48</a></td><td class="gimble-part">Partly <a href="#note-57">57</a> <a href="#note-61">61</a></td><td class="gimble-part">Partly <a href="#note-68">68</a> <a href="#note-72">72</a></td></tr>
<tr><th scope="row"><code>delete</code></th><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td></tr>
<tr><th scope="row"><code>listDeleted</code></th><td class="gimble-part">Partly <a href="#note-10">10</a></td><td class="gimble-yes">Yes</td><td class="gimble-no">No</td><td class="gimble-no">No</td><td class="gimble-no">No</td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>server.watch</code></th><td class="gimble-no">No</td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-33">33</a></td><td class="gimble-no">No</td><td class="gimble-part">Partly <a href="#note-60">60</a></td><td class="gimble-no">No</td></tr>
</tbody>
<tbody>
<tr class="gimble-object"><th scope="rowgroup" colspan="7"><span>Emails <code>client.emails</code></span></th></tr>
<tr><th scope="row"><code>list</code>, <code>all</code></th><td class="gimble-part">Partly <a href="#note-9">9</a></td><td class="gimble-yes">Yes</td><td class="gimble-no">No</td><td class="gimble-no">No</td><td class="gimble-part">Partly <a href="#note-58">58</a> <a href="#note-61">61</a></td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>get</code></th><td class="gimble-part">Partly <a href="#note-9">9</a></td><td class="gimble-yes">Yes</td><td class="gimble-no">No</td><td class="gimble-no">No</td><td class="gimble-part">Partly <a href="#note-58">58</a> <a href="#note-61">61</a></td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>create</code></th><td class="gimble-part">Partly <a href="#note-9">9</a></td><td class="gimble-part">Partly <a href="#note-19">19</a></td><td class="gimble-no">No</td><td class="gimble-no">No</td><td class="gimble-no">No</td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>update</code></th><td class="gimble-part">Partly <a href="#note-9">9</a></td><td class="gimble-part">Partly <a href="#note-19">19</a></td><td class="gimble-no">No</td><td class="gimble-no">No</td><td class="gimble-no">No</td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>delete</code></th><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-no">No</td><td class="gimble-no">No</td><td class="gimble-no">No</td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>listDeleted</code></th><td class="gimble-part">Partly <a href="#note-10">10</a></td><td class="gimble-yes">Yes</td><td class="gimble-no">No</td><td class="gimble-no">No</td><td class="gimble-no">No</td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>server.watch</code></th><td class="gimble-no">No</td><td class="gimble-yes">Yes</td><td class="gimble-no">No</td><td class="gimble-no">No</td><td class="gimble-part">Partly <a href="#note-60">60</a></td><td class="gimble-no">No</td></tr>
</tbody>
<tbody>
<tr class="gimble-object"><th scope="rowgroup" colspan="7"><span>Users <code>client.users</code></span></th></tr>
<tr><th scope="row"><code>list</code>, <code>all</code></th><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-20">20</a></td><td class="gimble-part">Partly <a href="#note-31">31</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-59">59</a></td><td class="gimble-part">Partly <a href="#note-69">69</a></td></tr>
<tr><th scope="row"><code>get</code></th><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-20">20</a></td><td class="gimble-part">Partly <a href="#note-31">31</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-59">59</a></td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>search</code></th><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-20">20</a></td><td class="gimble-part">Partly <a href="#note-31">31</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-59">59</a></td><td class="gimble-no">No</td></tr>
<tr><th scope="row"><code>server.watch</code></th><td class="gimble-no">No</td><td class="gimble-no">No</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-62">62</a></td><td class="gimble-no">No</td></tr>
</tbody>
<tbody>
<tr class="gimble-object"><th scope="rowgroup" colspan="7"><span>Options</span></th></tr>
<tr><th scope="row"><code>list</code> with <code>modifiedSince</code></th><td class="gimble-part">Partly <a href="#note-11">11</a></td><td class="gimble-part">Partly <a href="#note-21">21</a> <a href="#note-22">22</a></td><td class="gimble-part">Partly <a href="#note-34">34</a> <a href="#note-37">37</a></td><td class="gimble-part">Partly <a href="#note-49">49</a></td><td class="gimble-yes">Yes</td><td class="gimble-part">Partly <a href="#note-71">71</a> <a href="#note-73">73</a></td></tr>
<tr><th scope="row"><code>update</code>, <code>delete</code> with <code>expectedVersion</code></th><td class="gimble-yes">Yes</td><td class="gimble-no">No</td><td class="gimble-no">No</td><td class="gimble-yes">Yes</td><td class="gimble-yes">Yes</td><td class="gimble-no">No</td></tr>
</tbody>
</table>
</div>
<!-- /table -->

With `modifiedSince`, a list holds the records that changed since a time you give. With `expectedVersion`, a record that someone else has changed in the meantime is left alone, and you get the error `conflict`.

A customer's CRM plan and permissions can allow less than the table shows. `client.capabilities()` tells your code what each connection supports.

## Salesforce {#salesforce}

Salesforce calls companies accounts, deals opportunities and meetings events. Your customers sign in at Salesforce with OAuth.

```shell Install the Salesforce connector
npm install @gimble/server @gimble/salesforce
```

We've checked it by hand against a Salesforce test org. [The Salesforce connector's README](https://github.com/BlueRival/gimble-salesforce-connector#readme) covers setup, every field and the request limits.

### Partly supported in Salesforce

<!-- salesforce -->
<ol class="gimble-notes">
<li id="note-1" value="1"><strong>Companies:</strong> <code>status</code> and <code>emails</code> aren't supported. <code>domain</code> can be read, not set.</li>
<li id="note-2" value="2"><strong>Contacts:</strong> <code>status</code> isn't supported. <code>search</code> finds by <code>email</code> and <code>phone</code>, not by <code>name</code>.</li>
<li id="note-3" value="3"><strong>Leads:</strong> <code>convertedAt</code> and <code>status</code> aren't supported. <code>search</code> finds by <code>email</code> and <code>phone</code>, not by <code>name</code>.</li>
<li id="note-4" value="4"><strong>Deals:</strong> <code>lostReason</code>, <code>closedAt</code> and <code>status</code> aren't supported.</li>
<li id="note-5" value="5"><strong>Tasks:</strong> <code>bodyHtml</code> isn't supported. A due date can't have a time of day.</li>
<li id="note-6" value="6"><strong>Calls:</strong> <code>bodyHtml</code> and <code>phone</code> aren't supported. The start is a day, without a time.</li>
<li id="note-7" value="7"><strong>Meetings:</strong> <code>bodyHtml</code> isn't supported.</li>
<li id="note-8" value="8"><strong>Notes:</strong> <code>bodyHtml</code> isn't supported. <code>links</code> can't be changed after the record is made. At most one company, one contact, one lead and one deal can be linked.</li>
<li id="note-9" value="9"><strong>Emails:</strong> <code>ownerId</code> isn't supported. <code>subject</code>, <code>body</code>, <code>bodyHtml</code>, <code>at</code>, <code>direction</code> and <code>links</code> can't be changed after the record is made. At most one company and one deal can be linked.</li>
<li id="note-10" value="10"><strong>Companies, contacts, leads, deals, tasks, calls, meetings, notes and emails:</strong> <code>listDeleted</code> goes back 15 days.</li>
<li id="note-11" value="11"><strong>Companies, contacts, leads, deals, tasks, calls, meetings, notes, emails and users:</strong> A list with <code>modifiedSince</code> can miss a change.</li>
</ol>
<!-- /salesforce -->

## HubSpot {#hubspot}

HubSpot owners are the users in gimble. Your app signs in to a customer's account with OAuth, or to your own with a service key.

```shell Install the HubSpot connector
npm install @gimble/server @gimble/hubspot
```

We've checked it by hand against a HubSpot test account. [The HubSpot connector's README](https://github.com/BlueRival/gimble-hubspot-connector#readme) covers setup, every field, the scopes and the request limits.

### Partly supported in HubSpot

<!-- hubspot -->
<ol class="gimble-notes">
<li id="note-12" value="12"><strong>Companies:</strong> <code>emails</code> isn't supported.</li>
<li id="note-13" value="13"><strong>Contacts:</strong> <code>search</code> finds by <code>email</code> and <code>phone</code>, not by <code>name</code>.</li>
<li id="note-14" value="14"><strong>Leads:</strong> <code>companyName</code>, <code>website</code>, <code>convertedContactId</code>, <code>convertedCompanyId</code> and <code>convertedDealId</code> aren't supported. <code>source</code> can be read, not set. <code>ownerId</code> can't be changed after the record is made. <code>search</code> finds by <code>name</code>, not by <code>email</code> and <code>phone</code>.</li>
<li id="note-15" value="15"><strong>Deals:</strong> <code>source</code> isn't supported.</li>
<li id="note-16" value="16"><strong>Tasks:</strong> A due date needs a time of day.</li>
<li id="note-17" value="17"><strong>Meetings:</strong> <code>allDay</code> and <code>attendees</code> aren't supported.</li>
<li id="note-18" value="18"><strong>Notes:</strong> <code>subject</code> isn't supported.</li>
<li id="note-19" value="19"><strong>Emails:</strong> A lead can't be linked.</li>
<li id="note-20" value="20"><strong>Users:</strong> <code>timeZone</code> isn't supported.</li>
<li id="note-21" value="21"><strong>Companies, contacts, leads, deals, tasks, calls, meetings, notes and emails:</strong> A list with <code>modifiedSince</code> can miss a change.</li>
<li id="note-22" value="22"><strong>Users:</strong> <code>modifiedSince</code> isn't supported.</li>
</ol>
<!-- /hubspot -->

## Pipedrive {#pipedrive}

Pipedrive calls companies organizations and contacts people. Tasks, calls and meetings are all activities there, and gimble keeps them apart.

```shell Install the Pipedrive connector
npm install @gimble/server @gimble/pipedrive
```

We've checked it by hand against a Pipedrive test account. [The Pipedrive connector's README](https://github.com/BlueRival/gimble-pipedrive-connector#readme) covers setup, every field, the scopes and the request limits.

### Partly supported in Pipedrive

<!-- pipedrive -->
<ol class="gimble-notes">
<li id="note-23" value="23"><strong>Companies:</strong> <code>domain</code>, <code>description</code>, <code>annualRevenue</code>, <code>phones</code>, <code>parentCompanyId</code> and <code>emails</code> aren't supported. <code>search</code> finds by <code>name</code>, not by <code>domain</code>.</li>
<li id="note-24" value="24"><strong>Contacts:</strong> <code>title</code>, <code>birthday</code> and <code>addresses</code> can be read, not set.</li>
<li id="note-25" value="25"><strong>Leads:</strong> <code>website</code>, <code>source</code>, <code>leadStatus</code> and <code>convertedAt</code> aren't supported. <code>title</code> and <code>addresses</code> can be read, not set. <code>search</code> finds by <code>name</code>, not by <code>email</code> and <code>phone</code>. <code>convert</code> always makes a deal.</li>
<li id="note-26" value="26"><strong>Deals:</strong> <code>source</code> can be read, not set.</li>
<li id="note-27" value="27"><strong>Tasks:</strong> <code>priority</code> and <code>taskStatus</code> aren't supported. Times are full minutes, without seconds. At most one company, one lead and one deal can be linked.</li>
<li id="note-28" value="28"><strong>Calls:</strong> <code>direction</code>, <code>outcome</code> and <code>phone</code> aren't supported. Times are full minutes, without seconds. At most one company, one lead and one deal can be linked.</li>
<li id="note-29" value="29"><strong>Meetings:</strong> Times are full minutes, without seconds. At most one company, one lead and one deal can be linked.</li>
<li id="note-30" value="30"><strong>Notes:</strong> <code>subject</code> isn't supported. <code>links</code> can't be changed after the record is made. At most one company, one contact, one lead and one deal can be linked.</li>
<li id="note-31" value="31"><strong>Users:</strong> <code>firstName</code> and <code>lastName</code> aren't supported.</li>
<li id="note-32" value="32"><strong>Companies, contacts and deals:</strong> <code>server.watch</code> doesn't report records that are restored.</li>
<li id="note-33" value="33"><strong>Leads, tasks, calls, meetings and notes:</strong> <code>server.watch</code> doesn't report records that are restored or merged.</li>
<li id="note-34" value="34"><strong>Leads and notes:</strong> A list with <code>modifiedSince</code> can miss a change.</li>
<li id="note-35" value="35"><strong>Deals:</strong> <code>listDeleted</code> goes back 30 days.</li>
<li id="note-36" value="36"><strong>Notes:</strong> Custom fields are neither read nor written.</li>
<li id="note-37" value="37"><strong>Users:</strong> <code>modifiedSince</code> isn't supported.</li>
</ol>
<!-- /pipedrive -->

## Zoho CRM {#zoho-crm}

Zoho CRM calls companies accounts and meetings events. The connector works with all eight Zoho data centers.

```shell Install the Zoho CRM connector
npm install @gimble/server @gimble/zoho-crm
```

We've checked it by hand against a Zoho CRM test account. [The Zoho CRM connector's README](https://github.com/BlueRival/gimble-zoho-crm-connector#readme) covers setup, every field and the request limits.

### Partly supported in Zoho CRM

<!-- zoho-crm -->
<ol class="gimble-notes">
<li id="note-38" value="38"><strong>Companies:</strong> <code>status</code> and <code>emails</code> aren't supported. <code>domain</code> can be read, not set.</li>
<li id="note-39" value="39"><strong>Contacts:</strong> <code>status</code> isn't supported. <code>search</code> finds by <code>email</code> and <code>phone</code>, not by <code>name</code>.</li>
<li id="note-40" value="40"><strong>Leads:</strong> <code>status</code> isn't supported. <code>search</code> finds by <code>email</code> and <code>phone</code>, not by <code>name</code>. A deal that <code>convert</code> makes needs a <code>closeDate</code>.</li>
<li id="note-41" value="41"><strong>Deals:</strong> <code>closedAt</code> and <code>status</code> aren't supported.</li>
<li id="note-42" value="42"><strong>Tasks:</strong> <code>bodyHtml</code> isn't supported. A due date can't have a time of day. At most one company, one contact, one lead and one deal can be linked.</li>
<li id="note-43" value="43"><strong>Calls:</strong> <code>bodyHtml</code> and <code>phone</code> aren't supported. <code>direction</code> and <code>links</code> can't be changed after the record is made. At most one company, one contact, one lead and one deal can be linked.</li>
<li id="note-44" value="44"><strong>Meetings:</strong> <code>bodyHtml</code> isn't supported. A lead can't be linked. At most one company, one contact and one deal can be linked.</li>
<li id="note-45" value="45"><strong>Notes:</strong> <code>bodyHtml</code> isn't supported. <code>ownerId</code> can be read, not set. <code>links</code> can't be changed after the record is made. At most one company, one contact, one lead and one deal can be linked.</li>
<li id="note-46" value="46"><strong>Companies, contacts, leads, deals, tasks, calls and meetings:</strong> <code>listDeleted</code> goes back 60 days.</li>
<li id="note-47" value="47"><strong>Companies, contacts, leads, deals, tasks, calls and meetings:</strong> <code>server.watch</code> doesn't report records that are restored or merged.</li>
<li id="note-48" value="48"><strong>Notes:</strong> Custom fields are neither read nor written.</li>
<li id="note-49" value="49"><strong>Notes and users:</strong> <code>modifiedSince</code> isn't supported.</li>
</ol>
<!-- /zoho-crm -->

## Dynamics 365 Sales {#dynamics-365}

Dynamics 365 Sales calls companies accounts, deals opportunities and meetings appointments. Each business process flow for deals is one pipeline.

```shell Install the Dynamics 365 Sales connector
npm install @gimble/server @gimble/dynamics-365
```

**It has not run against a real environment yet.** We built it from Microsoft's documentation. [The Dynamics 365 Sales connector's README](https://github.com/BlueRival/gimble-dynamics-365-connector#readme) covers setup, every field and the request limits.

### Partly supported in Dynamics 365 Sales

<!-- dynamics-365 -->
<ol class="gimble-notes">
<li id="note-50" value="50"><strong>Companies:</strong> <code>domain</code> can be read, not set.</li>
<li id="note-51" value="51"><strong>Contacts:</strong> <code>search</code> finds by <code>email</code> and <code>phone</code>, not by <code>name</code>.</li>
<li id="note-52" value="52"><strong>Leads:</strong> <code>convertedAt</code> isn't supported. <code>search</code> finds by <code>email</code> and <code>phone</code>, not by <code>name</code>.</li>
<li id="note-53" value="53"><strong>Deals:</strong> <code>source</code>, <code>lostReason</code>, <code>closedAt</code> and <code>status</code> aren't supported.</li>
<li id="note-54" value="54"><strong>Tasks:</strong> <code>bodyHtml</code> isn't supported. A due date needs a time of day. At most one company, one contact, one lead and one deal can be linked.</li>
<li id="note-55" value="55"><strong>Calls:</strong> <code>outcome</code> and <code>bodyHtml</code> aren't supported. At most one company, one contact, one lead and one deal can be linked.</li>
<li id="note-56" value="56"><strong>Meetings:</strong> <code>bodyHtml</code> isn't supported. <code>attendees</code> can't be changed after the record is made. At most one company, one contact, one lead and one deal can be linked.</li>
<li id="note-57" value="57"><strong>Notes:</strong> <code>bodyHtml</code> isn't supported. <code>links</code> can't be changed after the record is made. At most one company, one contact, one lead and one deal can be linked.</li>
<li id="note-58" value="58"><strong>Emails:</strong> <code>body</code> isn't supported.</li>
<li id="note-59" value="59"><strong>Users:</strong> <code>timeZone</code> isn't supported.</li>
<li id="note-60" value="60"><strong>Companies, contacts, leads, deals, tasks, calls, meetings, notes and emails:</strong> <code>server.watch</code> doesn't report records that are restored or merged.</li>
<li id="note-61" value="61"><strong>Notes and emails:</strong> Custom fields are neither read nor written.</li>
<li id="note-62" value="62"><strong>Users:</strong> <code>server.watch</code> doesn't report records that are deleted.</li>
</ol>
<!-- /dynamics-365 -->

## Freshsales {#freshsales}

Freshsales has no separate leads: a lead there is a contact. Companies are accounts, and meetings are appointments.

```shell Install the Freshsales connector
npm install @gimble/server @gimble/freshsales
```

We've checked it by hand against a Freshsales test account. [The Freshsales connector's README](https://github.com/BlueRival/gimble-freshsales-connector#readme) covers setup, every field and the request limits.

### Partly supported in Freshsales

<!-- freshsales -->
<ol class="gimble-notes">
<li id="note-63" value="63"><strong>Companies:</strong> <code>domain</code>, <code>description</code>, <code>employeeCount</code> and <code>emails</code> aren't supported. <code>search</code> finds by <code>name</code>, not by <code>domain</code>.</li>
<li id="note-64" value="64"><strong>Contacts:</strong> <code>birthday</code> isn't supported. <code>search</code> finds by <code>email</code> and <code>name</code>, not by <code>phone</code>.</li>
<li id="note-65" value="65"><strong>Deals:</strong> <code>closedAt</code> isn't supported.</li>
<li id="note-66" value="66"><strong>Tasks:</strong> <code>priority</code>, <code>taskStatus</code>, <code>completedAt</code> and <code>bodyHtml</code> aren't supported. A due date needs a time of day. A lead can't be linked. At most one company, one contact and one deal can be linked.</li>
<li id="note-67" value="67"><strong>Meetings:</strong> <code>bodyHtml</code> isn't supported. <code>ownerId</code> can be read, not set. <code>attendees</code> can't be changed after the record is made. A lead can't be linked. At most one company, one contact and one deal can be linked.</li>
<li id="note-68" value="68"><strong>Notes:</strong> <code>subject</code>, <code>ownerId</code>, <code>links</code> and <code>bodyHtml</code> aren't supported. <code>links</code> can't be changed after the record is made. A lead can't be linked. At most one company, one contact and one deal can be linked.</li>
<li id="note-69" value="69"><strong>Users:</strong> <code>firstName</code>, <code>lastName</code>, <code>email</code> and <code>timeZone</code> aren't supported.</li>
<li id="note-70" value="70"><strong>Companies, contacts and deals:</strong> <code>server.watch</code> doesn't report records that are deleted, restored or merged.</li>
<li id="note-71" value="71"><strong>Companies, contacts, deals, tasks and meetings:</strong> A list with <code>modifiedSince</code> can miss a change.</li>
<li id="note-72" value="72"><strong>Tasks, meetings and notes:</strong> Custom fields are neither read nor written.</li>
<li id="note-73" value="73"><strong>Users:</strong> <code>modifiedSince</code> isn't supported.</li>
</ol>
<!-- /freshsales -->

## Express {#express}

Express is a web framework for Node.js, not a CRM. `@gimble/express` adds the web addresses to your Express 5 app that a customer needs to connect a CRM, and that a CRM needs to report changes.

```shell Install the routes for Express
npm install @gimble/server @gimble/express
```

[The Express package's README](https://github.com/BlueRival/gimble-express#readme) shows how to add the routes to a server.

## Release status of the connectors {#status}

Every package on this page is an early preview at version 0.0.x, and its interface will change.
